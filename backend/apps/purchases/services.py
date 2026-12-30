from decimal import Decimal

from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.billing.models import Document
from apps.billing.services import duplicate_supplier_invoice
from apps.commands.services import Conflict, check_version, lock_key
from apps.inventory.models import Balance
from apps.inventory.services import base_quantity, identify, lock_articles, require_state
from apps.suppliers.models import Supplier

from .models import (
    InvoiceMatch,
    OrderLine,
    PurchaseOrder,
    PurchaseReturn,
    Receipt,
    ReceiptLine,
    ReturnLine,
)


def submit(posting, data):
    lock_key("directory:contacts")
    supplier = get_object_or_404(
        Supplier.objects.select_for_update(of=("self",)).select_related("party"),
        pk=data["supplier"],
        active=True,
        party__active=True,
    )
    articles = lock_articles(item["sku"] for item in data["lines"])
    order = PurchaseOrder.objects.create(
        site=posting.site,
        supplier=supplier,
        supplier_name=supplier.party.name,
        reference=data["reference"],
        reason=posting.reason,
        submitted_id=posting.command,
    )
    for item in data["lines"]:
        sku = articles[item["sku"]]
        ordered, _ = base_quantity(sku, item["quantity"])
        rate = sku.rates.filter(ends=None).first()
        OrderLine.objects.create(
            order=order,
            sku=sku,
            code=sku.code,
            unit=sku.base_unit.code,
            ordered=ordered,
            unit_paise=item["unitPaise"],
            tax_mode=sku.tax_mode,
            tax_code=sku.tax_class.code if sku.tax_class else "",
            gst=rate.percent if rate else None,
        )
    return order


def receive(posting, order, data):
    require_state(order, "approved", "partial")
    lines = {line.pk: line for line in order.lines.select_for_update().order_by("pk")}
    articles = lock_articles(line.sku_id for line in lines.values())
    receipt = Receipt.objects.create(
        order=order,
        supplier=order.supplier,
        command_id=posting.command,
        reference=data["reference"],
        reason=posting.reason,
    )
    changed = set()
    for item in data["lines"]:
        line = lines.get(item["line"])
        if not line:
            raise ValidationError("Choose a line from this purchase order.")
        sku = articles[line.sku_id]
        amount, _ = base_quantity(sku, item["quantity"])
        if line.received + amount > line.ordered:
            raise Conflict("over_receipt", "Quantity exceeds outstanding purchase units.")
        balance, _ = identify(posting.site, sku, item)
        move = posting.move(balance, amount, "purchase", reference=receipt.reference)
        ReceiptLine.objects.create(receipt=receipt, line=line, movement=move)
        line.received += amount
        changed.add(line.pk)
    for pk in changed:
        lines[pk].save(update_fields=["received", "updated_at"])
    order.state = (
        "received" if all(line.received == line.ordered for line in lines.values()) else "partial"
    )
    posting.events.append(("purchase.delivery", receipt))


def return_sources(posting, receipt, items, request=None):
    # The receipt lock serializes competing claims. SKU locks serialize physical custody.
    originals = {
        line.pk: line for line in receipt.lines.select_related("line", "movement__balance").all()
    }
    keys = {item["original"] for item in items}
    if len(keys) != len(items) or not keys <= originals.keys():
        raise ValidationError("Select each original receipt line at most once.")
    articles = lock_articles(originals[key].line.sku_id for key in keys)
    pending = {}
    for item in items:
        original = originals[item["original"]]
        amount, _ = base_quantity(articles[original.line.sku_id], item["quantity"])
        claims = original.returns.exclude(request__state="cancelled")
        if request is not None:
            claims = claims.exclude(request=request)
        claimed = claims.aggregate(total=Sum("quantity"))["total"] or 0
        if amount + claimed > original.movement.delta:
            raise Conflict("return_limit", "Return exceeds remaining units on the receipt.")
        received = original.movement.balance
        source = (
            Balance.objects.select_for_update()
            .filter(
                site=posting.site,
                sku_id=received.sku_id,
                lot_id=received.lot_id,
                serial_id=received.serial_id,
                condition=item.get("condition", received.condition),
            )
            .first()
        )
        # Different receipt splits can draw from the same physical balance.
        # During approval each preceding movement has already reduced that balance.
        if request is None and source:
            pending[source.pk] = pending.get(source.pk, 0) + amount
        if not source or source.quantity < pending.get(source.pk, amount):
            raise Conflict("return_stock", "Insufficient matching units at the receiving location.")
        yield original, source, amount


def request_return(posting, data):
    lock_key("directory:contacts")
    receipt = get_object_or_404(
        Receipt.objects.select_for_update(of=("self",)),
        pk=data["receipt"],
        order__site=posting.site,
        supplier__active=True,
    )
    request = PurchaseReturn.objects.create(
        receipt=receipt,
        reference=data["reference"],
        submitted_id=posting.command,
        reason=posting.reason,
    )
    lines = [
        ReturnLine(request=request, original=original, source=source, quantity=amount)
        for original, source, amount in return_sources(posting, receipt, data["lines"])
    ]
    ReturnLine.objects.bulk_create(lines)
    return request


def approve_return(posting, request):
    posting.decide(request, "returned")
    receipt = get_object_or_404(
        Receipt.objects.select_for_update(of=("self",)),
        pk=request.receipt_id,
        order__site=posting.site,
        supplier__active=True,
    )
    lines = {row.original_id: row for row in request.lines.select_related("source").order_by("pk")}
    items = [
        dict(original=row.original_id, quantity=row.quantity, condition=row.source.condition)
        for row in lines.values()
    ]
    for original, source, amount in return_sources(posting, receipt, items, request):
        row = lines[original.pk]
        if row.source_id != source.pk:
            raise Conflict("return_identity", "The original return identity changed.")
        row.movement = posting.move(source, -amount, "purchase_return", reference=request.reference)
        row.save(update_fields=["movement", "updated_at"])


def compare_invoice(posting, data):
    draft = get_object_or_404(
        Document.objects.select_for_update(),
        pk=data["draft"],
        branch=posting.site.branch,
        kind="invoice",
        party_role="supplier",
        state="draft",
    )
    check_version(draft, data["draftVersion"])
    lock_key("directory:contacts")
    if duplicate_supplier_invoice(draft):
        raise Conflict("duplicate_supplier_invoice", "Supplier reference is duplicated.")
    receipt = get_object_or_404(
        Receipt.objects.select_for_update(of=("self",)),
        pk=data["receipt"],
        order__site=posting.site,
        supplier__party=draft.party,
    )
    if (
        InvoiceMatch.objects.filter(draft_version=F("draft__version"), matched=True)
        .filter(Q(draft=draft) | Q(receipt=receipt))
        .exists()
    ):
        raise Conflict("already_matched", "This draft or receipt already has a current match.")
    invoiced = {}
    delivered = {}
    for line in draft.lines.select_related("unit"):
        invoiced.setdefault(line.sku_id, []).append(line)
    for part in receipt.lines.select_related("movement", "line"):
        delivered.setdefault(part.line.sku_id, []).append(part)
    details = []
    for key in sorted(invoiced.keys() | delivered.keys()):
        rows = invoiced.get(key, [])
        splits = delivered.get(key, [])
        agreed = splits[0].line if splits else None
        billed = sum((row.quantity for row in rows), Decimal(0))
        actual = sum((part.movement.delta for part in splits), Decimal(0))
        issues = []
        if not splits:
            issues.append("Missing goods receipt line")
        if not rows:
            issues.append("Missing invoice line")
        if billed != actual:
            issues.append("Quantity mismatch")
        if agreed and any(line.rate != agreed.unit_paise for line in rows):
            issues.append("Price mismatch")
        if agreed and any(line.unit.code != agreed.unit for line in rows):
            issues.append("Unit mismatch")
        if any(line.discount for line in rows):
            issues.append("Discount review")
        details.append(
            dict(
                id=str(key),
                code=agreed.code if agreed else rows[0].facts["sku"],
                unit=agreed.unit if agreed else rows[0].unit.code,
                received=format(actual, "f"),
                invoiced=format(billed, "f"),
                agreedPaise=str(agreed.unit_paise) if agreed else "",
                rates=", ".join(str(line.rate) for line in rows),
                invoiceLines=", ".join(str(line.line_no) for line in rows),
                receiptLines=", ".join(str(part.pk) for part in splits),
                issues=", ".join(issues),
            )
        )
    return InvoiceMatch.objects.create(
        draft=draft,
        draft_version=draft.version,
        receipt=receipt,
        reference=draft.reference,
        command_id=posting.command,
        matched=all(not row["issues"] for row in details),
        lines=details,
    )

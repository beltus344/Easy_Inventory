import json
from collections import defaultdict
from decimal import localcontext

from django.core.serializers.json import DjangoJSONEncoder
from django.db.models import Prefetch, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.billing.models import Document, DocumentLine
from apps.billing.services import save_snapshot, snapshot_body
from apps.business.models import FiscalYear, Registration
from apps.commands.services import Conflict, check_version
from apps.customers.models import Customer
from apps.inventory.models import Balance
from apps.inventory.services import (
    Posting,
    base_quantity,
    bucket,
    eligible_stock,
    lock_articles,
    require_state,
)
from apps.payments.services import MAX_PAISE, decide_refunds, reserve_refunds, settle
from apps.pos.models import Cart
from apps.pos.services import advance, check_attempt
from apps.products.models import UnitConversion
from apps.products.services import articles

from .models import Allocation, ReturnItem, Sale, SaleReturn


def catalog():
    return (
        articles()
        .filter(active=True, base_unit__active=True)
        .select_related("tax_class")
        .defer("product__image")
        .prefetch_related(
            Prefetch(
                "conversions",
                queryset=UnitConversion.objects.filter(
                    valid_to=None, unit__active=True
                ).select_related("unit"),
                to_attr="active_conversions",
            )
        )
    )


def pricing(sku):
    now = timezone.now()
    prices = {
        p.price_list.code: p.amount
        for p in sku.current_prices
        if p.starts <= now and p.price_list.active
    }
    rate = prices.get("Retail")
    mrp = prices.get("MRP")
    if not sku.non_taxable or any(r.percent for r in sku.current_rates):
        return None, "Only explicitly non-taxable products with no GST are eligible."
    if not rate or rate % 1 or rate > MAX_PAISE:
        return None, "A positive retail price in whole paise is required."
    if mrp is not None and rate > mrp:
        return None, "Retail price exceeds MRP."
    return int(rate), ""


def availability(rows, site):
    stock = eligible_stock(Balance.objects.filter(site=site, sku__in=rows)).order_by()
    totals = dict(stock.values("sku_id").annotate(total=Sum("free")).values_list("sku_id", "total"))
    for sku in rows:
        rate, blocked = pricing(sku)
        yield dict(
            id=sku.pk,
            name=sku.product.name,
            sku=sku.code,
            variant=sku.variant,
            version=sku.version,
            unit=sku.base_unit.code,
            units=[sku.base_unit.code, *[c.unit.code for c in sku.active_conversions]],
            packSize=str(sku.pack_size),
            weighted=sku.weighted,
            serialized=sku.tracking in ("serial", "both"),
            price=str(rate) if rate else None,
            blocked=blocked,
            available=str(totals.get(sku.pk, 0)),
        )


def calculate(shift, data, *, lock=False, reserved=None):
    branch = shift.branch
    if (
        Registration.objects.filter(installation=branch.installation).exists()
        or branch.installation.currency != "INR"
    ):
        raise Conflict(
            "policy_blocked", "Local checkout is limited to unregistered INR businesses."
        )
    customer = None
    if data.get("customer"):
        query = Customer.objects.select_related("party")
        if lock:
            query = query.select_for_update()
        customer = get_object_or_404(query, id=data["customer"], active=True, party__active=True)
    ids = {row["product"] for row in data["lines"]}
    if lock:
        lock_articles(ids)
    products = {s.pk: s for s in catalog().filter(pk__in=ids)}
    if ids != products.keys():
        raise Conflict("unavailable", "Product or base unit is no longer active.")
    eligible = eligible_stock(
        Balance.objects.filter(site=shift.site, sku_id__in=ids), allocated=reserved is not None
    ).select_related("sku__base_unit", "lot", "serial")
    if reserved is not None:
        eligible = eligible.filter(pk__in=reserved)
    if lock:
        eligible = eligible.select_for_update(of=("self",))
    pools = defaultdict(list)
    remaining = {}
    for b in eligible:
        pools[b.sku_id, b.serial.code if b.serial else None].append(b)
        remaining[b.pk] = reserved[b.pk] if reserved is not None else b.free
    lines = []
    total = 0
    for row in data["lines"]:
        sku = products[row["product"]]
        rate, blocked = pricing(sku)
        if blocked:
            raise Conflict("policy_blocked", blocked)
        if row["expectedPrice"] != rate or row["productVersion"] != sku.version:
            raise Conflict("stale_price", "Product or price changed. Remove and reselect the item.")
        amount, conversion = base_quantity(sku, row["quantity"], row.get("unit"))
        serialized = sku.tracking in ("serial", "both")
        if serialized != bool(row.get("serial")) or (serialized and amount != 1):
            raise ValidationError("Enter one valid serial per serialized unit only.")
        with localcontext() as ctx:
            ctx.prec = 48
            gross = amount * rate
            if gross % 1 or gross + total > MAX_PAISE:
                raise Conflict(
                    "precision", "The amount must be within range and exact in whole paise."
                )
            total += int(gross)
        needed = amount
        splits = []
        for b in pools[sku.pk, row.get("serial")]:
            if reserved is not None and b.pk != row["balance"]:
                continue
            used = min(needed, remaining[b.pk])
            if used:
                remaining[b.pk] -= used
                splits.append((b, used))
                needed -= used
            if not needed:
                break
        if needed:
            raise Conflict(
                "insufficient_stock",
                f"Insufficient eligible stock for {sku.code} at this location. Check the serial and expiry.",
            )
        facts = dict(
            product=str(sku.pk),
            family=str(sku.product_id),
            name=sku.product.name,
            sku=sku.code,
            variant=sku.variant,
            unit=sku.base_unit.code,
            entered=str(row["quantity"]),
            enteredUnit=row.get("unit", sku.base_unit.code),
            conversion=str(conversion.pk) if conversion else None,
            nonTaxable=True,
            taxMode=sku.tax_mode,
            classification=sku.tax_class.system if sku.tax_class else None,
            taxCode=sku.tax_class.code if sku.tax_class else None,
            splits=[
                dict(
                    batch=b.lot.code if b.lot else None,
                    expiry=b.lot.expiry.isoformat() if b.lot and b.lot.expiry else None,
                    serial=b.serial.code if b.serial else None,
                    quantity=str(used),
                )
                for b, used in splits
            ],
        )
        line = DocumentLine(
            line_no=len(lines) + 1,
            sku=sku,
            unit=sku.base_unit,
            quantity=amount,
            rate=rate,
            gross=int(gross),
            tax=0,
            discount=0,
            facts=facts,
        )
        lines.append((line, splits))
    return total, lines, customer


def save_cart(shift, data, state):
    cart = Cart.objects.select_for_update().filter(pk=data["cartId"]).first()
    if cart:
        if (
            cart.shift_id != shift.pk
            or cart.state != "resumed"
            or data.get("cartVersion") != cart.version
        ):
            raise Conflict("cart_changed", "This cart is unavailable or was already processed.")
        cart.version += 1
    elif "cartVersion" in data:
        raise Conflict("unknown_cart", "Resume an existing cart.")
    else:
        cart = Cart(id=data["cartId"], shift=shift)
    cart.lines = json.loads(json.dumps(data["lines"], cls=DjangoJSONEncoder))
    cart.customer_id = data.get("customer")
    cart.state = state
    cart.save(force_insert=cart._state.adding)
    advance(shift)
    return cart


def hold(shift, data):
    _, items, _ = calculate(shift, data, lock=True)
    for row, (item, _) in zip(data["lines"], items, strict=True):
        sku = item.sku
        row.update(
            label=f"{sku.product.name} · {sku.code}",
            units=[sku.base_unit.code, *[c.unit.code for c in sku.active_conversions]],
        )
    cart = save_cart(shift, data, "held")
    return cart, [("pos.held", cart)]


def change_cart(shift, pk, version, resume):
    from apps.pos.serializers import Basket

    cart = get_object_or_404(Cart.objects.select_for_update(), pk=pk, shift=shift)
    check_version(cart, version)
    require_state(cart, "held", "resumed")
    if resume:
        form = Basket(
            data=dict(
                shift=shift.pk,
                cartId=cart.pk,
                lines=[
                    {k: v for k, v in row.items() if k not in {"label", "units"}}
                    for row in cart.lines
                ],
                customer=cart.customer_id,
            )
        )
        form.is_valid(raise_exception=True)
        calculate(shift, form.validated_data, lock=True)
    cart.state = "resumed" if resume else "cancelled"
    advance(cart)
    advance(shift)
    return cart, [("pos." + cart.state, cart)]


def checkout(shift, key, data, *, reserved=None):
    check_attempt(shift, key, data)
    total, lines, customer = calculate(shift, data, lock=True, reserved=reserved)
    cart = save_cart(shift, data, "converted")
    today = timezone.localdate()
    installation = shift.branch.installation
    years = list(
        FiscalYear.objects.filter(installation=installation, starts__lte=today, ends__gt=today)[:2]
    )
    if len(years) != 1:
        raise Conflict("year", "A unique current financial year is required.")
    doc = Document.objects.create(
        branch=shift.branch,
        installation=installation,
        year=years[0],
        date=today,
        actor=shift.operator,
        kind="receipt",
        reference=str(cart.pk),
        gross=total,
        total=total,
        tax=0,
        taxable=total,
        discount=0,
        party=customer.party if customer else None,
        party_role="customer" if customer else "",
    )
    sale = Sale.objects.create(
        pk=cart.pk,
        shift=shift,
        document=doc,
        command_id=key,
        status="paid" if all(t["method"] == "Cash" for t in data["tenders"]) else "recorded",
    )
    posting = Posting(shift.operator_id, key, shift.site, "Internal retail sale")
    for line, splits in lines:
        line.document = doc
        line.save()
        for balance, qty in splits:
            movement = posting.move(balance, -qty, "sale", reference=str(sale.pk))
            Allocation.objects.create(line=line, movement=movement)
    events = [("pos.checkout", sale), *posting.events]
    payments = settle(sale, data["tenders"], events)
    doc.finalized_at = timezone.now()
    doc.taxable = 0
    doc.state = "internal"
    doc.save()
    body = snapshot_body(doc)
    body.update(
        sale=str(sale.pk),
        terminal=shift.terminal.name,
        site=shift.site.code,
        operator=shift.operator.display_name,
        payments=payments,
        internal=True,
    )
    events.append(("pos.receipt", save_snapshot(doc, body)))
    return sale, events


def request_return(shift, key, data, scope):
    original = get_object_or_404(
        Sale.objects.select_for_update(of=("self",)),
        pk=data["sale"],
        shift__in=scope,
        shift__site=shift.site,
    )
    if original.returns.exclude(state="declined").exists():
        raise Conflict("already_returned", "This sale already has a return.")
    amounts = reserve_lines(original, data)
    lines = list(original.document.lines.all())
    lock_articles([line.sku_id for line in lines])
    request = SaleReturn.objects.create(sale=original, shift=shift, submitted_id=key)
    ReturnItem.objects.bulk_create(
        [
            ReturnItem(
                request=request,
                original=line,
                quantity=amounts[line.pk],
                condition=data["condition"],
            )
            for line in lines
        ]
    )
    events = [("pos.return.request", request)]
    reserve_refunds(request, events)
    advance(shift)
    return request, events


def review_return(shift, actor, key, pk, version, approve):
    request = get_object_or_404(
        SaleReturn.objects.select_for_update(of=("self",)).select_related("sale", "submitted"),
        pk=pk,
        shift=shift,
    )
    check_version(request, version)
    require_state(request, "pending")
    request.shift = shift
    request.decision_id = key
    events = [("pos.return.approve" if approve else "pos.return.decline", request)]
    if approve:
        items = {item.original_id: item for item in request.lines.select_related("original")}
        lock_articles(item.original.sku_id for item in items.values())
        posting = Posting(actor.pk, key, shift.site, request.submitted.reason)
        for issue in (
            Allocation.objects.filter(line_id__in=items, original=None)
            .select_related(
                "movement__balance__sku__base_unit",
                "movement__balance__lot",
                "movement__balance__serial",
            )
            .order_by("line_id", "pk")
        ):
            item = items[issue.line_id]
            source = issue.movement.balance
            dest, _ = bucket(shift.site, source.sku, source.lot, source.serial, item.condition)
            movement = posting.move(
                dest, -issue.movement.delta, "sale_return", reference=str(request.pk)
            )
            Allocation.objects.create(
                line_id=issue.line_id, movement=movement, original=issue, returned=item
            )
        events.extend(posting.events)
        request.state = "refunded" if request.sale.status == "paid" else "unsettled"
    else:
        request.state = "declined"
    advance(request)
    decide_refunds(request, events)
    advance(shift)
    return request, events


def return_limits(sale):
    used = {
        row["original_id"]: (row["pending"], row["returned"])
        for row in ReturnItem.objects.filter(request__sale=sale)
        .values("original_id")
        .annotate(
            pending=Sum("quantity", filter=Q(request__state="pending"), default=0),
            returned=Sum(
                "quantity", filter=Q(request__state__in=["refunded", "unsettled"]), default=0
            ),
        )
    }
    for line in sale.document.lines.order_by("line_no"):
        pending, returned = used.get(line.pk, (0, 0))
        yield dict(
            line=line.pk,
            sku=line.facts["sku"],
            sold=line.quantity,
            pending=pending,
            returned=returned,
            remaining=line.quantity - pending - returned,
            allocations=line.facts["splits"],
        )


def reserve_lines(original, data):
    limits = list(return_limits(original))
    requested = data.get("items")
    amounts = (
        {item["line"]: item["quantity"] for item in requested}
        if requested
        else {row["line"]: row["sold"] for row in limits}
    )
    if requested and (
        len(amounts) != len(requested) or amounts.keys() - {row["line"] for row in limits}
    ):
        raise Conflict("return_lines", "Use each original receipt line once.")
    for row in limits:
        if amounts.get(row["line"], 0) > row["remaining"]:
            raise Conflict("return_limit", "Return exceeds the remaining original quantity.")
    if any(amounts.get(row["line"]) != row["sold"] for row in limits):
        raise Conflict("partial_blocked", "Only full original-sale returns are approved.")
    return amounts

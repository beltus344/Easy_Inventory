import hashlib
import json
from decimal import localcontext

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.business.models import (
    BusinessSettings,
    DocumentPolicy,
    FiscalYear,
    Installation,
    NumberSeries,
)
from apps.commands.services import Conflict, lock_key
from apps.customers.models import Customer
from apps.products.services import articles
from apps.suppliers.models import Supplier

from .models import Document, DocumentLine, Snapshot


def save_layout(layout, data):
    if layout and layout.kind != data["kind"]:
        raise ValidationError({"kind": "Template type cannot change."})
    layout = layout or DocumentPolicy(installation=Installation.objects.get())
    for key in ("kind", "paper", "thermal", "footer"):
        setattr(layout, key, data[key])
    layout.save()
    return layout


def create_series(data, branch):
    year = FiscalYear.objects.filter(
        pk=data["year"], installation_id=branch.installation_id
    ).first()
    if not year:
        raise ValidationError({"year": "Choose a financial year."})
    registration = None
    if data["scope"] == "registration":
        registration = branch.registration
        if not registration:
            raise ValidationError({"scope": "The selected branch has no registration."})
    return NumberSeries.objects.create(
        year=year, registration=registration, kind=data["kind"], prefix=data["prefix"]
    )


def draft_lines(document, rows):
    skus = (
        articles()
        .filter(active=True, pk__in=[r["sku"] for r in rows])
        .select_related("tax_class")
        .in_bulk()
    )
    lines = []
    for i, row in enumerate(rows, 1):
        sku = skus.get(row["sku"])
        if not sku or row["quantity"] * 10**sku.base_unit.scale % 1:
            raise ValidationError(
                {"lines": f"Line {i} needs an active SKU and valid unit precision."}
            )
        with localcontext() as ctx:
            ctx.prec = 40
            gross = row["quantity"] * row["rate"]
        if gross != gross.to_integral_value() or row["discount"] > gross:
            raise ValidationError(
                {"lines": f"Check line {i}. Fractional paise and excess discounts are unsupported."}
            )
        tax = sku.current_rates[0] if sku.current_rates else None
        facts = {
            "name": sku.product.name,
            "description": sku.product.description,
            "sku": sku.code,
            "variant": sku.variant,
            "unit": sku.base_unit.code,
            "skuVersion": sku.version,
            "classification": sku.tax_class.system if sku.tax_class else None,
            "taxCode": sku.tax_class.code if sku.tax_class else None,
            "taxMode": sku.tax_mode,
            "ratePercent": str(tax.percent) if tax else None,
            "effectiveFrom": tax.starts.isoformat() if tax else None,
        }
        lines.append(
            DocumentLine(
                document=document,
                line_no=i,
                sku=sku,
                unit=sku.base_unit,
                quantity=row["quantity"],
                rate=row["rate"],
                gross=int(gross),
                discount=int(row["discount"]),
                facts=facts,
            )
        )
    return lines


def duplicate_supplier_invoice(document):
    return (
        Document.objects.filter(
            kind="invoice",
            party_role="supplier",
            party=document.party,
            reference__iexact=document.reference,
        )
        .exclude(pk=document.pk)
        .exists()
    )


def save_document(document, data, actor, branch):
    year = FiscalYear.objects.filter(
        pk=data["year"],
        installation_id=branch.installation_id,
        starts__lte=data["date"],
        ends__gt=data["date"],
    ).first()
    if not year:
        raise ValidationError({"year": "The date must fall within the selected financial year."})
    if document and document.state != "draft":
        raise Conflict("locked", "Finalized documents are locked.")
    lock_key("catalog:references")
    lock_key("directory:contacts")
    document = document or Document(installation_id=branch.installation_id, branch=branch)
    document.year = year
    document.registration_id = branch.registration_id
    document.actor = actor
    document.date = data["date"]
    document.reference = data["reference"]
    document.kind = data["kind"]
    document.party = None
    document.party_role = ""
    for role, model in (("customer", Customer), ("supplier", Supplier)):
        if data[role]:
            partner = (
                model.objects.filter(pk=data[role], active=True, party__active=True)
                .select_related("party")
                .first()
            )
            if not partner:
                raise ValidationError({role: "Choose an active contact."})
            document.party = partner.party
            document.party_role = role
    if (
        document.kind == "invoice"
        and document.party_role == "supplier"
        and duplicate_supplier_invoice(document)
    ):
        raise Conflict(
            "duplicate_supplier_invoice", "A draft already uses this supplier invoice reference."
        )
    lines = draft_lines(document, data["lines"])
    document.gross = sum(line.gross for line in lines)
    document.discount = sum(line.discount for line in lines)
    if document.gross > 9007199254740991:
        raise ValidationError({"lines": "Gross exceeds the supported paise range."})
    document.save()
    document.lines.all().delete()
    DocumentLine.objects.bulk_create(lines)
    return document


def snapshot_body(doc):
    business, branch, party = doc.installation, doc.branch, doc.party
    policy = DocumentPolicy.objects.filter(
        installation=business, kind=doc.kind
    ).first() or BusinessSettings.objects.get(installation=business)
    addresses = {a.kind: a.address for a in party.addresses.filter(active=True)} if party else {}
    return {
        "id": str(doc.pk),
        "kind": doc.kind,
        "number": doc.number,
        "date": doc.date.isoformat(),
        "reference": doc.reference,
        "currency": doc.currency,
        "finalizedAt": doc.finalized_at.isoformat(),
        "business": {
            "name": business.display_name,
            "legalName": business.legal_name,
            "address": business.address,
            "gstin": doc.registration.gstin if doc.registration else None,
            "logo": business.logo,
        },
        "branch": {
            "id": str(branch.pk),
            "name": branch.name,
            "code": branch.code,
            "address": branch.address,
        },
        "party": {
            "id": str(party.pk),
            "role": doc.party_role,
            "name": party.name,
            "gstin": party.gstin,
            "addresses": addresses,
            "code": getattr(party, doc.party_role).code,
        }
        if party
        else None,
        "layout": {
            "id": str(policy.pk),
            "version": getattr(policy, "version", None),
            "paper": policy.paper,
            "thermal": policy.thermal,
            "footer": policy.footer,
        },
        "lines": [
            {
                **line.facts,
                "quantity": str(line.quantity),
                "rate": str(line.rate),
                "discount": str(line.discount),
                "gross": str(line.gross),
                "tax": str(line.tax) if line.tax is not None else None,
            }
            for line in doc.lines.all()
        ],
        **{
            field: str(value) if (value := getattr(doc, field)) is not None else None
            for field in ("gross", "discount", "tax", "taxable", "total")
        },
    }


def allocate(series_id):
    # Must run in the caller's issue transaction. No standalone allocation API.
    series = NumberSeries.objects.select_for_update().get(pk=series_id)
    if series.next_value >= 9223372036854775807:
        raise Conflict("exhausted", "Series exhausted. An approved replacement is required.")
    ordinal = series.next_value
    series.next_value += 1
    series.save(update_fields=["next_value", "updated_at"])
    return series, ordinal


@transaction.atomic
def _seal_estimate(document_id, series_id):
    """Mechanical boundary for nonposting estimates. The database issue gate remains closed."""
    doc = Document.objects.select_for_update().get(pk=document_id)
    if doc.state != "draft" or doc.kind not in ("quotation", "proforma"):
        raise Conflict("ineligible", "Only draft estimates are eligible.")
    lock_key("catalog:references")
    lock_key("directory:contacts")
    lock_key("finance:layout")
    series, ordinal = allocate(series_id)
    if (
        (doc.year_id, doc.kind) != (series.year_id, series.kind)
        or series.registration_id
        and doc.registration_id != series.registration_id
    ):
        raise Conflict("scope", "Wrong series.")
    doc.series = series
    doc.sequence = ordinal
    doc.number = f"{series.prefix}-{ordinal}"
    doc.finalized_at = timezone.now()
    doc.state = "finalized"
    doc.save()
    body = snapshot_body(doc)
    return save_snapshot(doc, body)


def save_snapshot(doc, body):
    encoded = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    return Snapshot.objects.create(
        document=doc, body=body, content_hash=hashlib.sha256(encoded).hexdigest()
    )

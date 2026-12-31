from decimal import Decimal

from django.db.models import F, OuterRef, Prefetch, Subquery
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.commands.services import Conflict

from .models import (
    SKU,
    Barcode,
    Brand,
    Category,
    Price,
    PriceList,
    Product,
    TaxClass,
    TaxRate,
    Unit,
)
from .serializers import PRICE_KEYS


def articles():
    parent = SKU.objects.filter(product_id=OuterRef("product_id"), variant="").exclude(
        pk=OuterRef("pk")
    )
    return (
        SKU.objects.select_related("product", "base_unit")
        .annotate(parent_id=Subquery(parent.values("pk")[:1]))
        .prefetch_related(
            Prefetch(
                "barcodes",
                queryset=Barcode.objects.filter(active=True).order_by(
                    "-primary_code", "created_at", "pk"
                ),
                to_attr="scans",
            ),
            Prefetch(
                "prices",
                queryset=Price.objects.filter(ends=None).select_related("price_list"),
                to_attr="current_prices",
            ),
            Prefetch("rates", queryset=TaxRate.objects.filter(ends=None), to_attr="current_rates"),
        )
    )


def active(model, key):
    if key is None:
        return None
    obj = model.objects.filter(pk=key, active=True).first()
    if not obj:
        raise ValidationError({model.__name__: "Choose an active record."})
    return obj


def unit_by_code(code):
    unit = Unit.objects.filter(code=code.lower(), active=True).first()
    if unit is None:
        raise ValidationError({"unit": "Choose an active unit code."})
    return unit


def save_scans(sku, codes):
    current = list(Barcode.objects.filter(sku=sku).order_by("-primary_code", "created_at", "pk"))
    if [b.value for b in current if b.active] == codes:
        return []
    if Barcode.objects.filter(value__in=codes).exclude(sku=sku).exists():
        raise Conflict("duplicate_barcode", "Barcode already assigned, including retired codes.")
    existing = {b.value: b for b in current}
    Barcode.objects.filter(sku=sku, active=True).update(
        active=False, primary_code=False, version=F("version") + 1, updated_at=timezone.now()
    )
    for index, value in enumerate(codes):
        barcode = existing.get(value) or Barcode(sku=sku, value=value)
        if value in existing:
            barcode.version += 1
        barcode.active = True
        barcode.primary_code = index == 0
        barcode.save()
    return [("barcodes.changed", sku)]


def save_prices(sku, data, now):
    current = {
        price.price_list.code: price
        for price in Price.objects.filter(sku=sku, ends=None).select_related("price_list")
    }
    values = {
        code: data.get(key, current[code].amount if code in current else None)
        for code, key in PRICE_KEYS.items()
    }
    if values["MRP"] is not None and values["Retail"] > values["MRP"]:
        raise ValidationError({"price": "Selling price exceeds MRP."})
    events = []
    series_list = list(PriceList.objects.filter(code__in=PRICE_KEYS, active=True))
    if len(series_list) != len(PRICE_KEYS):
        raise Conflict("price_lists", "Required price lists are unavailable.")
    for series in series_list:
        amount = values[series.code]
        old = current.get(series.code)
        if (old.amount if old else None) == amount:
            continue
        if old:
            old.ends = now
            old.save(update_fields=["ends"])
        if amount is not None:
            price = Price.objects.create(
                sku=sku,
                price_list=series,
                amount=amount,
                starts=now,
                reason=data.get("reason", "Catalog edit" if current else "Initial price"),
            )
            events.append(("price.changed", price))
        else:
            events.append(("price.closed", old))
    return events


def save_family(obj, data):
    fields = ("name", "description", "image", "category", "brand")
    if obj and "parent" in data and data["parent"] != obj.parent_id:
        raise ValidationError({"parent": "An existing SKU cannot change product family."})
    parent_id = obj.parent_id if obj else data.get("parent")
    if parent_id:
        parent = active(SKU, parent_id)
        if parent.variant or not data.get("variant", obj.variant if obj else ""):
            raise ValidationError({"variant": "Choose a default SKU and enter a distinct variant."})
        family = parent.product
        if any(
            key in data
            and data[key] != getattr(family, key + "_id" if key in ("category", "brand") else key)
            for key in fields
        ):
            raise ValidationError({"parent": "Edit shared details on the parent product."})
        return family
    if data.get("variant"):
        raise ValidationError({"parent": "A variant needs a parent product."})
    family = obj.product if obj else Product()
    changed = False
    for key in fields:
        if key not in data:
            continue
        value = data[key]
        if key in ("category", "brand"):
            value = active(Category if key == "category" else Brand, value)
        if getattr(family, key) != value:
            setattr(family, key, value)
            changed = True
    if changed:
        family.save()
        if obj:
            family.skus.exclude(pk=obj.pk).update(
                version=F("version") + 1, updated_at=timezone.now()
            )
    return family


def save_article(obj, data):
    if (
        obj
        and (
            data.get("unit", obj.base_unit.code) != obj.base_unit.code
            or data.get("tracking", obj.tracking) != obj.tracking
            or data.get("expiryTracking", obj.expiry_tracking) != obj.expiry_tracking
        )
        and (obj.balance_set.exists() or obj.orderline_set.exists())
    ):
        raise Conflict(
            "in_use", "Stock and purchase history fixes the unit and tracking configuration."
        )
    family = save_family(obj, data)
    sku = obj or SKU(product=family)
    if "unit" in data:
        unit = unit_by_code(data["unit"])
        if obj and obj.base_unit_id != unit.id and obj.conversions.exists():
            raise ValidationError({"unit": "Cannot replace a base unit with conversion history."})
        sku.base_unit = unit
    if "taxClass" in data:
        sku.tax_class = active(TaxClass, data["taxClass"])
    mapping = {
        "sku": "code",
        "variant": "variant",
        "min": "min_qty",
        "reorder": "reorder_qty",
        "packSize": "pack_size",
        "tracking": "tracking",
        "nonTaxable": "non_taxable",
        "weighted": "weighted",
        "expiryTracking": "expiry_tracking",
        "taxMode": "tax_mode",
    }
    for key, field in mapping.items():
        if key in data:
            setattr(sku, field, data[key])
    if sku.non_taxable:
        rate = (
            data["gst"]
            if "gst" in data
            else sku.rates.filter(ends=None).values_list("percent", flat=True).first()
            if obj
            else None
        )
        if rate:
            raise ValidationError(
                {
                    "nonTaxable": "Remove the nonzero GST rate before marking this product non-taxable."
                }
            )
    if not obj and "reorder" not in data:
        sku.reorder_qty = sku.min_qty
    if sku.min_qty > sku.reorder_qty or sku.pack_size <= 0:
        raise ValidationError(
            {"reorder": "Reorder must cover minimum stock and pack size must be positive."}
        )
    if sku.weighted and sku.base_unit.dimension != "mass":
        raise ValidationError({"weighted": "Weighted products require a mass unit."})
    if sku.expiry_tracking and sku.tracking not in ("batch", "both"):
        raise ValidationError({"tracking": "Expiry tracking requires batches."})
    scale = Decimal(10) ** sku.base_unit.scale
    if any(value * scale % 1 for value in (sku.min_qty, sku.reorder_qty, sku.pack_size)):
        raise ValidationError({"unit": "Quantity exceeds the precision of this unit."})
    if SKU.objects.filter(code__iexact=sku.code).exclude(pk=sku.pk).exists():
        raise Conflict("duplicate_sku", "SKU already exists.")
    sku.save()
    now = timezone.now()
    events = []
    if "barcodes" in data:
        events.extend(save_scans(sku, data["barcodes"]))
    if any(key in data for key in PRICE_KEYS.values()):
        events.extend(save_prices(sku, data, now))
    if "gst" in data or "taxClass" in data:
        old = sku.rates.filter(ends=None).first()
        percent = data.get("gst", old.percent if old else None)
        if old and (old.percent != percent or old.classification_id != sku.tax_class_id):
            old.ends = now
            old.save(update_fields=["ends"])
            old = None
        if old is None and percent is not None:
            TaxRate.objects.create(
                sku=sku, classification=sku.tax_class, percent=percent, starts=now
            )
    return sku, events

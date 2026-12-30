import csv
import io
import re
from decimal import Decimal

from django.db.models.functions import Trim, Upper
from rest_framework.exceptions import ValidationError

from .models import SKU, Barcode, Unit
from .serializers import ProductDetail, ProductInput

HEADER = ["Name", "SKU", "Price", "Cost", "GST", "Barcode", "Unit", "MRP", "Wholesale"]


def to_paise(value):
    if not re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,2})?", value):
        raise ValueError("Use non-negative rupees with at most two decimal places.")
    return str(int(Decimal(value) * 100))


def preview(text):
    try:
        reader = csv.reader(io.StringIO(text.lstrip("\ufeff")), strict=True)
        header = next(reader, [])
        if header != HEADER:
            raise ValidationError(
                {"csv": "Use the catalog template with unit codes and no stock quantities."}
            )
        batch = list(reader)
        if len(batch) > 100:
            raise ValidationError({"csv": "Import up to 100 products at a time."})
        skus = [r[1].strip().upper() for r in batch if len(r) == len(HEADER)]
        identifiers = [r[5].strip() for r in batch if len(r) == len(HEADER)]
        rows = []
        seen = set(
            SKU.objects.annotate(normalized=Upper(Trim("code")))
            .filter(normalized__in=skus)
            .values_list("normalized", flat=True)
        )
        scans = set(Barcode.objects.filter(value__in=identifiers).values_list("value", flat=True))
        units = set(Unit.objects.filter(active=True).values_list("code", flat=True))
        for index, row in enumerate(batch, 2):
            item = {"row": index, "error": "", "name": "", "sku": ""}
            rows.append(item)
            try:
                if len(row) != len(HEADER):
                    raise ValueError("Check the column count.")
                name, sku, price, cost, gst, barcode, unit, mrp, wholesale = (
                    s.strip() for s in row
                )
                item.update(name=name, sku=sku)
                if unit.lower() not in units:
                    raise ValueError("Unknown or archived unit.")
                if sku.upper() in seen:
                    raise ValueError("Duplicate SKU.")
                if barcode and barcode in scans:
                    raise ValueError("Duplicate barcode.")
                values = dict(
                    name=name,
                    sku=sku,
                    price=to_paise(price),
                    unit=unit,
                    gst=gst or None,
                    barcodes=[barcode] if barcode else [],
                )
                for key, val in (("cost", cost), ("mrp", mrp), ("wholesale", wholesale)):
                    if val:
                        values[key] = to_paise(val)
                form = ProductInput(data=values, partial=True)
                if not form.is_valid():
                    raise ValueError("Invalid " + ", ".join(form.errors))
                if mrp and int(values["price"]) > int(values["mrp"]):
                    raise ValueError("Price exceeds MRP.")
                seen.add(sku.upper())
                scans.add(barcode)
                item["values"] = form.validated_data
            except ValueError as exc:
                item["error"] = str(exc)
        if not rows:
            raise ValidationError({"csv": "Provide at least one product."})
        return rows
    except csv.Error as exc:
        raise ValidationError({"csv": "Malformed CSV."}) from exc


def export_catalog(rows, grants):
    stream = io.StringIO()
    writer = csv.writer(stream, quoting=csv.QUOTE_ALL)
    writer.writerow(HEADER)
    for sku in rows:
        data = ProductDetail(sku, context={"grants": grants}).data

        def rupees(key, record=data):
            return format(Decimal(record[key]) / 100, ".2f") if record.get(key) is not None else ""

        cells = [
            data["name"],
            data["sku"],
            rupees("price"),
            rupees("cost"),
            data.get("gst") or "",
            next(iter(data["barcodes"]), ""),
            data["unit"],
            rupees("mrp"),
            rupees("wholesale"),
        ]
        writer.writerow(["'" + s if re.match(r"^\s*[=+@＝＋＠－\t\n\r-]", s) else s for s in cells])
    return stream.getvalue()

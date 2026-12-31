import re
from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.business.serializers import validate_image
from apps.commands.serializers import CommandInput, StrictInput

from .models import (
    SKU,
    Barcode,
    Brand,
    Category,
    Price,
    PriceList,
    TaxClass,
    TaxRate,
    Unit,
    UnitConversion,
)


class CategoryInput(CommandInput):
    name = serializers.CharField(max_length=120)
    description = serializers.CharField(required=False, allow_blank=True, max_length=500)
    parent = serializers.UUIDField(required=False, allow_null=True)
    kind = serializers.ChoiceField(choices=["Category", "Subcategory"], required=False)


class CategoryDetail(serializers.ModelSerializer):
    kind = serializers.SerializerMethodField()

    def get_kind(self, obj) -> str:
        return "Subcategory" if obj.parent_id else "Category"

    class Meta:
        model = Category
        fields = ("id", "name", "description", "parent", "kind", "active", "version")


class BrandInput(CommandInput):
    name = serializers.CharField(max_length=120)


class BrandDetail(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ("id", "name", "active", "version")


class UnitInput(CommandInput):
    code = serializers.RegexField(r"^[a-zA-Z][a-zA-Z0-9_-]{0,23}$")
    dimension = serializers.ChoiceField(choices=["count", "mass", "volume", "length"])
    scale = serializers.IntegerField(min_value=0, max_value=6)


class UnitDetail(serializers.ModelSerializer):
    class Meta:
        model = Unit
        fields = ("id", "code", "dimension", "scale", "active", "version")


class TaxInput(CommandInput):
    system = serializers.ChoiceField(choices=["HSN", "SAC"])
    code = serializers.RegexField(r"^[0-9]{4,12}$")
    description = serializers.CharField(required=False, allow_blank=True, max_length=240)


class TaxDetail(serializers.ModelSerializer):
    class Meta:
        model = TaxClass
        fields = ("id", "system", "code", "description", "active", "version")


class ExactDecimal(serializers.DecimalField):
    def to_internal_value(self, data):
        if not isinstance(data, str) or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", data):
            raise serializers.ValidationError("Supply an unsigned fixed-point string.")
        return super().to_internal_value(data)


@extend_schema_field(
    {
        "type": "string",
        "pattern": "^[0-9]{1,16}$",
        "description": "INR paise, up to 9007199254740991.",
    }
)
class Paise(ExactDecimal):
    def __init__(self, **kwargs):
        super().__init__(
            max_digits=16, decimal_places=0, max_value=Decimal("9007199254740991"), **kwargs
        )


class Code(serializers.RegexField):
    def __init__(self):
        super().__init__(r"^[ -~]{1,64}$")

    def to_internal_value(self, data):
        if not isinstance(data, str) or "," in data:
            raise serializers.ValidationError("Use a text barcode without commas.")
        return super().to_internal_value(data)


class ProductInput(CommandInput):
    name = serializers.CharField(max_length=180)
    sku = serializers.CharField(max_length=80)
    parent = serializers.UUIDField(required=False, allow_null=True)
    variant = serializers.CharField(max_length=100, allow_blank=True, required=False)
    description = serializers.CharField(max_length=1000, allow_blank=True, required=False)
    image = serializers.CharField(max_length=666700, required=False, allow_blank=True)
    category = serializers.UUIDField(required=False, allow_null=True)
    brand = serializers.UUIDField(required=False, allow_null=True)
    unit = serializers.CharField(max_length=24)
    taxClass = serializers.UUIDField(required=False, allow_null=True)
    gst = ExactDecimal(
        max_digits=9, decimal_places=6, max_value=Decimal(100), required=False, allow_null=True
    )
    taxMode = serializers.ChoiceField(choices=["Inclusive", "Exclusive"], required=False)
    price = Paise()
    cost = Paise(required=False, allow_null=True)
    wholesale = Paise(required=False, allow_null=True)
    mrp = Paise(required=False, allow_null=True)
    reason = serializers.CharField(max_length=200, required=False)
    min = ExactDecimal(max_digits=20, decimal_places=6, required=False)
    reorder = ExactDecimal(max_digits=20, decimal_places=6, required=False)
    packSize = ExactDecimal(max_digits=20, decimal_places=6, required=False)
    nonTaxable = serializers.BooleanField(required=False)
    weighted = serializers.BooleanField(required=False)
    tracking = serializers.ChoiceField(choices=["none", "batch", "serial", "both"], required=False)
    expiryTracking = serializers.BooleanField(required=False)
    barcodes = serializers.ListField(child=Code(), required=False, max_length=20)

    validate_image = staticmethod(validate_image)

    def validate_barcodes(self, values):
        if len(set(values)) != len(values):
            raise serializers.ValidationError("Duplicate barcode.")
        return values


class ProductDetail(serializers.ModelSerializer):
    name = serializers.CharField(source="product.name")
    description = serializers.CharField(source="product.description")
    image = serializers.CharField(source="product.image")
    category = serializers.UUIDField(source="product.category_id", allow_null=True)
    brand = serializers.UUIDField(source="product.brand_id", allow_null=True)
    sku = serializers.CharField(source="code")
    unit = serializers.CharField(source="base_unit.code")
    parent = serializers.UUIDField(source="parent_id", allow_null=True)
    taxClass = serializers.UUIDField(source="tax_class_id", allow_null=True)
    taxMode = serializers.CharField(source="tax_mode")
    barcodes = serializers.SerializerMethodField()

    def get_barcodes(self, obj) -> list[str]:
        return [scan.value for scan in obj.scans]

    price = serializers.CharField(read_only=True)
    cost = serializers.CharField(read_only=True, required=False, allow_null=True)
    wholesale = serializers.CharField(read_only=True, allow_null=True)
    mrp = serializers.CharField(read_only=True, allow_null=True)
    gst = serializers.CharField(read_only=True, allow_null=True)
    min = serializers.DecimalField(source="min_qty", max_digits=20, decimal_places=6)
    reorder = serializers.DecimalField(source="reorder_qty", max_digits=20, decimal_places=6)
    packSize = serializers.DecimalField(source="pack_size", max_digits=20, decimal_places=6)
    nonTaxable = serializers.BooleanField(source="non_taxable")
    expiryTracking = serializers.BooleanField(source="expiry_tracking")

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for key in ("price", "cost", "wholesale", "mrp"):
            data[key] = None
        for price in instance.current_prices:
            data[PRICE_KEYS[price.price_list.code]] = str(int(price.amount))
        if "cost_read" not in self.context["grants"]:
            data.pop("cost", None)
        data["gst"] = (
            format(instance.current_rates[0].percent, "f") if instance.current_rates else None
        )
        return data

    class Meta:
        model = SKU
        fields = (
            "id",
            "name",
            "description",
            "image",
            "sku",
            "parent",
            "variant",
            "category",
            "brand",
            "unit",
            "taxClass",
            "taxMode",
            "gst",
            "price",
            "cost",
            "mrp",
            "wholesale",
            "barcodes",
            "min",
            "reorder",
            "packSize",
            "tracking",
            "nonTaxable",
            "weighted",
            "expiryTracking",
            "active",
            "version",
        )


PRICE_KEYS = {"Retail": "price", "Purchase": "cost", "Wholesale": "wholesale", "MRP": "mrp"}


class ConversionInput(CommandInput):
    sku = serializers.UUIDField()
    unit = serializers.CharField(max_length=24)
    numerator = serializers.IntegerField(min_value=1, max_value=10**12)
    denominator = serializers.IntegerField(min_value=1, max_value=10**12)


class ConversionDetail(serializers.ModelSerializer):
    unit = serializers.CharField(source="unit.code")

    class Meta:
        model = UnitConversion
        fields = ("id", "sku", "unit", "numerator", "denominator", "valid_from", "valid_to")


class ScanInput(CommandInput):
    sku = serializers.UUIDField()
    value = Code()


class PriceInput(CommandInput):
    sku = serializers.UUIDField()
    list = serializers.ChoiceField(choices=["Retail", "MRP", "Wholesale", "Purchase"])
    amount = Paise()
    reason = serializers.CharField(max_length=200)


class ScanDetail(serializers.ModelSerializer):
    class Meta:
        model = Barcode
        fields = ("id", "value", "sku", "primary_code", "active")


class PriceDetail(serializers.ModelSerializer):
    list = serializers.CharField(source="price_list.code")

    class Meta:
        model = Price
        fields = ("id", "sku", "list", "amount", "starts", "ends", "reason")


class ListDetail(serializers.ModelSerializer):
    class Meta:
        model = PriceList
        fields = ("id", "code", "purpose", "currency")


class RateDetail(serializers.ModelSerializer):
    class Meta:
        model = TaxRate
        fields = ("id", "sku", "classification", "percent", "starts", "ends")


class PreviewRow(serializers.Serializer):
    row = serializers.IntegerField()
    name = serializers.CharField()
    sku = serializers.CharField()
    error = serializers.CharField(allow_blank=True)


class PreviewResult(serializers.Serializer):
    rows = PreviewRow(many=True)


class PreviewInput(StrictInput):
    csv = serializers.CharField(max_length=250000, trim_whitespace=False)


class ImportInput(CommandInput, PreviewInput):
    pass

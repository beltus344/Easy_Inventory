from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Lower, Trim, Upper

from apps.business.models import Entity, Master


class Category(Master):
    parent = models.ForeignKey("self", related_name="children", null=True, on_delete=models.PROTECT)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                F("parent"), Lower(Trim("name")), nulls_distinct=False, name="unique_sibling"
            ),
            models.CheckConstraint(condition=~Q(parent=F("id")), name="category_not_self"),
        ]

    def __str__(self):
        return self.name


class Brand(Master):
    name = models.CharField(max_length=120)

    class Meta:
        constraints = [models.UniqueConstraint(Lower(Trim("name")), name="brand_name")]

    def __str__(self):
        return self.name


class Unit(Master):
    code = models.CharField(max_length=24, unique=True)
    dimension = models.CharField(max_length=12)
    scale = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(scale__lte=6) & (~Q(dimension="count") | Q(scale=0)), name="unit_scale"
            ),
            models.CheckConstraint(
                condition=Q(code=Lower(Trim("code"))) & ~Q(code=""), name="unit_code"
            ),
        ]

    def __str__(self):
        return self.code


class TaxClass(Master):
    system = models.CharField(max_length=3)
    code = models.CharField(max_length=12)
    description = models.CharField(max_length=240, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["system", "code"], name="tax_code"),
            models.CheckConstraint(condition=Q(system__in=["HSN", "SAC"]), name="tax_system"),
        ]

    def __str__(self):
        return f"{self.system} {self.code}"


class Product(Entity):
    """Family information shared by the default article and its variants."""

    name = models.CharField(max_length=180, db_index=True)
    category = models.ForeignKey(Category, null=True, on_delete=models.PROTECT)
    brand = models.ForeignKey(Brand, null=True, on_delete=models.PROTECT)
    description = models.TextField(blank=True)
    image = models.TextField(blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["category", "name"]),
            models.Index(fields=["brand", "name"]),
        ]

    def __str__(self):
        return self.name


class SKU(Master):
    product = models.ForeignKey(Product, related_name="skus", on_delete=models.PROTECT)
    code = models.CharField(max_length=80)
    variant = models.CharField(max_length=100, blank=True)
    base_unit = models.ForeignKey(Unit, on_delete=models.PROTECT)
    tax_class = models.ForeignKey(TaxClass, null=True, on_delete=models.PROTECT)
    tax_mode = models.CharField(max_length=10, default="Exclusive")
    tracking = models.CharField(max_length=8, default="none")
    expiry_tracking = models.BooleanField(default=False)
    weighted = models.BooleanField(default=False)
    non_taxable = models.BooleanField(default=False)
    pack_size = models.DecimalField(max_digits=20, decimal_places=6, default=1)
    min_qty = models.DecimalField(max_digits=20, decimal_places=6, default=0)
    reorder_qty = models.DecimalField(max_digits=20, decimal_places=6, default=0)

    class Meta:
        indexes = [models.Index(fields=["product", "active"])]
        constraints = [
            models.UniqueConstraint(Upper(Trim("code")), name="sku_code"),
            models.UniqueConstraint(F("product"), Lower(Trim("variant")), name="family_variant"),
            models.CheckConstraint(
                condition=~Q(code="") & Q(code=Trim("code")), name="nonblank_sku"
            ),
            models.CheckConstraint(
                condition=Q(min_qty__gte=0, reorder_qty__gte=F("min_qty"), pack_size__gt=0),
                name="sku_limits",
            ),
            models.CheckConstraint(
                condition=Q(tracking__in=["none", "batch", "serial", "both"])
                & (Q(expiry_tracking=False) | Q(tracking__in=["batch", "both"])),
                name="sku_tracking",
            ),
            models.CheckConstraint(
                condition=Q(tax_mode__in=["Inclusive", "Exclusive"]), name="sku_pricing_mode"
            ),
        ]

    def __str__(self):
        return self.code


class Barcode(Master):
    sku = models.ForeignKey(SKU, related_name="barcodes", on_delete=models.PROTECT)
    value = models.CharField(max_length=64, unique=True)
    primary_code = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["sku"], condition=Q(primary_code=True), name="primary_scan"
            ),
            models.CheckConstraint(
                condition=~Q(value="") & Q(value=Trim("value")), name="nonblank_scan"
            ),
        ]

    def __str__(self):
        return self.value


class UnitConversion(Entity):
    sku = models.ForeignKey(SKU, related_name="conversions", on_delete=models.PROTECT)
    unit = models.ForeignKey(Unit, on_delete=models.PROTECT)
    numerator = models.PositiveBigIntegerField()
    denominator = models.PositiveBigIntegerField()
    valid_from = models.DateTimeField()
    valid_to = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["sku", "unit", "valid_from"], name="conversion_start"),
            models.UniqueConstraint(
                fields=["sku", "unit"], condition=Q(valid_to=None), name="current_conversion"
            ),
            models.CheckConstraint(
                condition=Q(numerator__gt=0, denominator__gt=0)
                & (Q(valid_to=None) | Q(valid_to__gt=F("valid_from"))),
                name="conversion_ratio",
            ),
        ]

    def __str__(self):
        return f"{self.unit_id} x {self.numerator}/{self.denominator}"


class PriceList(Master):
    code = models.CharField(max_length=32, unique=True)
    purpose = models.CharField(max_length=12)
    currency = models.CharField(max_length=3, default="INR")

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(
                    currency="INR",
                    purpose__in=["retail", "wholesale", "mrp", "reference", "customer"],
                ),
                name="price_purpose",
            )
        ]

    def __str__(self):
        return self.code


class Price(Entity):
    sku = models.ForeignKey(SKU, related_name="prices", on_delete=models.PROTECT)
    price_list = models.ForeignKey(PriceList, on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=24, decimal_places=8)
    starts = models.DateTimeField()
    ends = models.DateTimeField(null=True)
    reason = models.CharField(max_length=200)

    class Meta:
        indexes = [models.Index(fields=["price_list", "starts"])]
        constraints = [
            models.UniqueConstraint(fields=["sku", "price_list", "starts"], name="price_start"),
            models.UniqueConstraint(
                fields=["sku", "price_list"], condition=Q(ends=None), name="current_price"
            ),
            models.CheckConstraint(
                condition=Q(amount__gte=0) & (Q(ends=None) | Q(ends__gt=F("starts"))),
                name="price_range",
            ),
        ]

    def __str__(self):
        return f"{self.amount} paise"


class TaxRate(Entity):
    """Dated catalog rate for an SKU. No invoice tax components or posting policy."""

    sku = models.ForeignKey(SKU, related_name="rates", on_delete=models.PROTECT)
    classification = models.ForeignKey(TaxClass, null=True, on_delete=models.PROTECT)
    percent = models.DecimalField(max_digits=9, decimal_places=6)
    starts = models.DateTimeField()
    ends = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["sku"], condition=Q(ends=None), name="current_gst"),
            models.CheckConstraint(
                condition=Q(percent__gte=0, percent__lte=100)
                & (Q(ends=None) | Q(ends__gt=F("starts"))),
                name="catalog_gst_range",
            ),
        ]

    def __str__(self):
        return f"{self.percent}%"

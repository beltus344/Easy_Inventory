from decimal import Decimal

from rest_framework import serializers as s

from apps.commands.serializers import StrictInput
from apps.inventory.serializers import (
    REVIEW_FIELDS,
    Identification,
    Reference,
    ReviewDetail,
    StockDecision,
    StockQuantity,
)
from apps.products.serializers import Paise

from .models import (
    InvoiceMatch,
    OrderLine,
    PurchaseOrder,
    PurchaseReturn,
    Receipt,
    ReceiptLine,
    ReturnLine,
)


class OrderItem(StrictInput):
    sku = s.UUIDField()
    quantity = StockQuantity()
    unitPaise = Paise(min_value=Decimal(0))


class OrderInput(StockDecision):
    reference = Reference(max_length=80)
    supplier = s.UUIDField()
    lines = OrderItem(many=True, allow_empty=False, max_length=100)


class DeliveryItem(Identification):
    line = s.UUIDField()
    quantity = StockQuantity()
    condition = s.ChoiceField(choices=["sellable", "quarantined", "damaged"], default="sellable")


class DeliveryInput(StockDecision):
    reference = Reference(max_length=80)
    lines = DeliveryItem(many=True, allow_empty=False, max_length=100)


class OrderLineDetail(s.ModelSerializer):
    tracking = s.CharField(source="sku.tracking")
    expiryTracking = s.BooleanField(source="sku.expiry_tracking")

    class Meta:
        model = OrderLine
        fields = (
            "id",
            "code",
            "sku",
            "unit",
            "tracking",
            "expiryTracking",
            "ordered",
            "received",
            "unit_paise",
            "tax_mode",
            "tax_code",
            "gst",
        )


class OrderDetail(ReviewDetail):
    lines = OrderLineDetail(many=True)

    class Meta:
        model = PurchaseOrder
        fields = (*REVIEW_FIELDS, "site", "supplier", "supplier_name", "reference", "lines")


class DeliveryDetail(s.ModelSerializer):
    unit = s.CharField(source="line.unit")
    unitPaise = s.CharField(source="line.unit_paise")
    sku = s.UUIDField(source="line.sku_id")
    returnable = s.SerializerMethodField()

    def get_returnable(self, obj) -> str:
        return format(
            obj.movement.delta
            - sum(line.quantity for line in obj.returns.all() if line.request.state != "cancelled"),
            "f",
        )

    quantity = s.DecimalField(source="movement.delta", max_digits=20, decimal_places=6)
    code = s.CharField(source="movement.code")
    batch = s.CharField(source="movement.balance.lot.code", default="")
    expiry = s.DateField(source="movement.balance.lot.expiry", default=None, allow_null=True)
    serial = s.CharField(source="movement.balance.serial.code", default="")
    condition = s.CharField(source="movement.balance.condition")

    class Meta:
        model = ReceiptLine
        fields = (
            "id",
            "line",
            "movement",
            "sku",
            "returnable",
            "unit",
            "unitPaise",
            "code",
            "quantity",
            "batch",
            "expiry",
            "serial",
            "condition",
        )


class ReceiptDetail(s.ModelSerializer):
    supplier_name = s.CharField(source="order.supplier_name")
    lines = DeliveryDetail(many=True)
    orderReference = s.CharField(source="order.reference")
    site = s.UUIDField(source="order.site_id")

    class Meta:
        model = Receipt
        fields = (
            "id",
            "site",
            "reference",
            "order",
            "orderReference",
            "supplier",
            "supplier_name",
            "command",
            "created_at",
            "reason",
            "lines",
        )


class ReturnItem(StrictInput):
    original = s.UUIDField()
    quantity = StockQuantity()
    condition = s.ChoiceField(choices=["sellable", "damaged", "quarantined"], required=False)


class ReturnInput(StockDecision):
    receipt = s.UUIDField()
    reference = Reference(max_length=80)
    lines = ReturnItem(many=True, allow_empty=False, max_length=100)


class ReturnedItem(s.ModelSerializer):
    code = s.CharField(source="original.line.code")
    unit = s.CharField(source="original.line.unit")
    unitPaise = s.CharField(source="original.line.unit_paise")
    sku = s.UUIDField(source="original.line.sku_id")
    batch = s.CharField(source="source.lot.code", default="")
    expiry = s.DateField(source="source.lot.expiry", default=None, allow_null=True)
    serial = s.CharField(source="source.serial.code", default="")
    condition = s.CharField(source="source.condition")

    class Meta:
        model = ReturnLine
        fields = (
            "id",
            "original",
            "sku",
            "code",
            "unit",
            "unitPaise",
            "batch",
            "serial",
            "expiry",
            "condition",
            "quantity",
            "movement",
        )


class ReturnDetail(ReviewDetail):
    lines = ReturnedItem(many=True)
    site = s.UUIDField(source="receipt.order.site_id")
    supplier = s.UUIDField(source="receipt.supplier_id")
    supplier_name = s.CharField(source="receipt.order.supplier_name")
    order = s.UUIDField(source="receipt.order_id")
    orderReference = s.CharField(source="receipt.order.reference")
    delivery = s.CharField(source="receipt.reference")

    class Meta:
        model = PurchaseReturn
        fields = (
            *REVIEW_FIELDS,
            "site",
            "supplier",
            "supplier_name",
            "order",
            "orderReference",
            "reference",
            "receipt",
            "delivery",
            "lines",
        )


class MatchInput(StockDecision):
    draft = s.UUIDField()
    draftVersion = s.IntegerField(min_value=1)
    receipt = s.UUIDField()


class ComparisonLine(s.Serializer):
    id = s.UUIDField()
    code = s.CharField()
    unit = s.CharField()
    received = s.CharField()
    invoiced = s.CharField()
    agreedPaise = s.CharField()
    rates = s.CharField()
    invoiceLines = s.CharField()
    receiptLines = s.CharField()
    issues = s.CharField()


class MatchDetail(s.ModelSerializer):
    lines = ComparisonLine(many=True, read_only=True)
    delivery = s.CharField(source="receipt.reference")
    orderReference = s.CharField(source="receipt.order.reference")
    site = s.UUIDField(source="receipt.order.site_id")
    state = s.SerializerMethodField()

    def get_state(self, obj) -> str:
        if obj.draft.version != obj.draft_version:
            return "superseded"
        return "matched" if obj.matched else "review"

    class Meta:
        model = InvoiceMatch
        fields = (
            "id",
            "draft",
            "draft_version",
            "receipt",
            "delivery",
            "reference",
            "orderReference",
            "site",
            "created_at",
            "state",
            "lines",
        )

import re
from decimal import Decimal

from rest_framework import serializers as s

from apps.commands.serializers import CommandInput, Scope, StrictInput
from apps.inventory.serializers import StockQuantity
from apps.payments.models import CashMovement, Payment, Refund
from apps.products.serializers import Paise
from apps.sales.models import Sale, SaleReturn

from .models import Adjustment, Cart, Shift


class Till(Scope):
    site = s.UUIDField()
    terminal = s.UUIDField()


class RegisterInput(CommandInput):
    context = Till()


class Opening(RegisterInput):
    opening = Paise(min_value=Decimal(0))


class Closing(RegisterInput):
    counted = Paise(min_value=Decimal(0))
    notes = s.CharField(required=False, allow_blank=True, max_length=240)


class Reason(RegisterInput):
    reason = s.CharField(max_length=240)


class DrawerInput(Reason):
    kind = s.ChoiceField(choices=["cash", "adjustment"])
    direction = s.ChoiceField(choices=["in", "out"])
    amount = Paise(min_value=Decimal(1))


class OnShift(RegisterInput):
    shift = s.UUIDField()


class Decision(Reason, OnShift):
    pass


class PhysicalReturn(Decision):
    sale = s.UUIDField()
    condition = s.ChoiceField(choices=["quarantined", "damaged", "sellable"], default="quarantined")


class BasketLine(StrictInput):
    product = s.UUIDField()
    productVersion = s.IntegerField(min_value=1)
    expectedPrice = Paise(min_value=Decimal(1))
    quantity = StockQuantity()
    unit = s.CharField(max_length=24, required=False)
    serial = s.CharField(max_length=80, required=False)


class Basket(StrictInput):
    shift = s.UUIDField()
    cartId = s.UUIDField()
    cartVersion = s.IntegerField(min_value=1, required=False)
    lines = BasketLine(many=True, min_length=1, max_length=100)
    customer = s.UUIDField(required=False, allow_null=True)


class Quote(Basket):
    context = Till()


class Hold(RegisterInput, Basket):
    pass


class Tender(StrictInput):
    id = s.UUIDField()
    method = s.ChoiceField(choices=["Cash", "UPI", "Card"])
    amount = Paise(min_value=Decimal(1))
    tendered = Paise(min_value=Decimal(1), required=False)
    reference = s.RegexField(r"^[A-Za-z0-9_-]{6,40}$", required=False)

    def validate(self, attrs):
        if attrs["method"] == "Cash":
            if "reference" in attrs or attrs.get("tendered", 0) < attrs["amount"]:
                raise s.ValidationError(
                    "Enter sufficient cash tendered without a payment reference."
                )
        else:
            ref = attrs.get("reference", "").upper()
            if "tendered" in attrs or not ref or len(re.sub(r"\D", "", ref)) >= 13:
                raise s.ValidationError(
                    "Use only a short transaction reference. Never enter card or banking details."
                )
            attrs["reference"] = ref
        return attrs


class Checkout(Hold):
    tenders = Tender(many=True, min_length=1, max_length=3)

    def validate_tenders(self, value):
        if any(len({t[k] for t in value}) != len(value) for k in ("id", "method")):
            raise s.ValidationError("Use each payment identifier and method once.")
        return value


class TerminalOption(Till):
    id = s.UUIDField()
    name = s.CharField()
    location = s.CharField()
    registered = s.BooleanField()


class Offer(s.Serializer):
    id = s.UUIDField()
    name = s.CharField()
    sku = s.CharField()
    variant = s.CharField(allow_blank=True)
    version = s.IntegerField()
    unit = s.CharField()
    units = s.ListField(child=s.CharField())
    packSize = s.CharField()
    weighted = s.BooleanField()
    serialized = s.BooleanField()
    available = s.CharField()
    blocked = s.CharField(allow_blank=True)
    price = s.CharField(allow_null=True)


class Quoted(s.Serializer):
    total = s.CharField()
    gross = s.ListField(child=s.CharField())
    tax = s.CharField()


class ShiftDetail(s.ModelSerializer):
    opening = s.CharField()
    counted = s.CharField(allow_null=True)
    expected = s.CharField(source="cash_total")
    variance = s.SerializerMethodField()
    cashier = s.CharField(source="operator.display_name")
    name = s.CharField(source="terminal.name")
    location = s.CharField(source="site.code")

    def get_variance(self, obj) -> str | None:
        return str(obj.counted - obj.expected) if obj.counted is not None else None

    class Meta:
        model = Shift
        fields = (
            "id",
            "version",
            "branch",
            "site",
            "terminal",
            "operator",
            "name",
            "cashier",
            "location",
            "state",
            "opening",
            "expected",
            "counted",
            "variance",
            "notes",
            "created_at",
            "closed_at",
        )


class CashEntry(s.ModelSerializer):
    delta = s.CharField()
    reason = s.CharField(source="command.reason", allow_blank=True)

    class Meta:
        model = CashMovement
        fields = ("id", "shift", "kind", "delta", "created_at", "reason", "payment", "refund")


class Review(s.ModelSerializer):
    reason = s.CharField(source="submitted.reason")
    operator = s.UUIDField(source="submitted.actor_id")
    branch = s.UUIDField(source="shift.branch_id")
    site = s.UUIDField(source="shift.site_id")
    terminal = s.UUIDField(source="shift.terminal_id")
    cashier = s.CharField(source="shift.operator.display_name")
    name = s.CharField(source="shift.terminal.name")


REVIEW_FIELDS = (
    "id",
    "shift",
    "cashier",
    "name",
    "branch",
    "terminal",
    "site",
    "version",
    "reason",
    "operator",
    "state",
    "created_at",
)


class AdjustmentDetail(Review):
    delta = s.CharField()

    class Meta:
        model = Adjustment
        fields = (*REVIEW_FIELDS, "delta")


class SaleReturnDetail(Review):
    total = s.CharField(source="sale.document.total")
    settlement = s.CharField(source="sale.status")
    condition = s.CharField(source="goods_condition")

    class Meta:
        model = SaleReturn
        fields = (*REVIEW_FIELDS, "sale", "condition", "settlement", "total")


class HeldLine(BasketLine):
    label = s.CharField()
    units = s.ListField(child=s.CharField())


class Held(s.ModelSerializer):
    lines = HeldLine(many=True)

    class Meta:
        model = Cart
        fields = ("id", "version", "state", "customer", "lines", "shift", "updated_at")


class SaleDetail(s.ModelSerializer):
    cashier = s.CharField(source="shift.operator.display_name")
    name = s.CharField(source="shift.terminal.name")
    site = s.UUIDField(source="shift.site_id")
    total = s.CharField(source="document.total")
    returned = s.CharField(allow_null=True)

    class Meta:
        model = Sale
        fields = (
            "id",
            "created_at",
            "cashier",
            "name",
            "total",
            "site",
            "shift",
            "document",
            "status",
            "returned",
        )


class ReceiptSplit(s.Serializer):
    batch = s.CharField(allow_null=True)
    serial = s.CharField(allow_null=True)
    expiry = s.DateField(allow_null=True)
    quantity = s.CharField()


class ReceiptLine(s.Serializer):
    product = s.UUIDField()
    family = s.UUIDField()
    sku = s.CharField()
    name = s.CharField()
    variant = s.CharField(allow_blank=True)
    unit = s.CharField()
    quantity = s.CharField()
    rate = s.CharField()
    entered = s.CharField()
    enteredUnit = s.CharField()
    conversion = s.UUIDField(allow_null=True)
    classification = s.CharField(allow_null=True)
    taxCode = s.CharField(allow_null=True)
    nonTaxable = s.BooleanField()
    taxMode = s.CharField()
    discount = s.CharField()
    tax = s.CharField()
    gross = s.CharField()
    splits = ReceiptSplit(many=True)


class ReceiptTender(s.Serializer):
    id = s.UUIDField()
    method = s.CharField()
    amount = s.CharField()
    tendered = s.CharField()
    change = s.CharField()
    status = s.CharField()


class ReceiptBody(s.Serializer):
    id = s.UUIDField()
    sale = s.UUIDField()
    reference = s.CharField()
    internal = s.BooleanField()
    number = s.CharField(allow_blank=True)
    kind = s.CharField()
    currency = s.CharField()
    finalizedAt = s.DateTimeField()
    date = s.DateField()
    business = s.DictField()
    branch = s.DictField()
    layout = s.DictField()
    party = s.DictField(allow_null=True)
    terminal = s.CharField()
    site = s.CharField()
    operator = s.CharField()
    lines = ReceiptLine(many=True)
    payments = ReceiptTender(many=True)
    gross = s.CharField()
    discount = s.CharField()
    tax = s.CharField()
    taxable = s.CharField()
    total = s.CharField()


class Receipt(SaleDetail):
    snapshot = ReceiptBody(source="document.snapshot.body")

    class Meta(SaleDetail.Meta):
        fields = (*SaleDetail.Meta.fields, "snapshot")


class PaymentDetail(s.ModelSerializer):
    amount = s.CharField()
    tendered = s.CharField()
    allocated = s.CharField(source="allocation.amount")
    document = s.UUIDField(source="allocation.document_id")

    class Meta:
        model = Payment
        fields = (
            "id",
            "sale",
            "method",
            "amount",
            "tendered",
            "status",
            "created_at",
            "allocated",
            "document",
            "reference",
        )


class RefundDetail(s.ModelSerializer):
    amount = s.CharField()
    sale = s.UUIDField(source="original.sale_id")

    class Meta:
        model = Refund
        fields = ("id", "sale", "original", "amount", "request", "created_at")

import re
from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers as s

from apps.commands.serializers import CommandInput, Outcome, Scope, StrictInput
from apps.inventory.serializers import StockQuantity
from apps.payments.models import CashMovement, Payment, Refund, RefundObligation
from apps.payments.services import electronic_only
from apps.products.serializers import Paise
from apps.sales.models import ReturnItem, Sale, SaleReturn
from apps.sales.services import return_limits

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


class ReturnQuantity(StrictInput):
    line = s.UUIDField()
    quantity = StockQuantity()


class PhysicalReturn(Decision):
    items = ReturnQuantity(many=True, required=False, min_length=1, max_length=100)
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
    payloadVersion = s.ChoiceField(choices=[1], required=False)
    tenders = Tender(many=True, min_length=1, max_length=3)

    def validate_tenders(self, value):
        if any(len({t[k] for t in value}) != len(value) for k in ("id", "method")):
            raise s.ValidationError("Use each payment identifier and method once.")
        return value


class Prepare(Checkout):
    payloadVersion = s.ChoiceField(choices=[1])


class Resolution(OnShift):
    outcome = s.ChoiceField(choices=["saved", "conflict", "absent"])
    checkoutId = s.UUIDField()
    cartId = s.UUIDField()


class PendingCheckout(s.Serializer):
    checkoutId = s.UUIDField(source="pk")
    cartId = s.UUIDField(source="cart_id")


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
    checkouts = s.SerializerMethodField()

    @extend_schema_field(PendingCheckout(many=True))
    def get_checkouts(self, obj):
        if obj.operator_id != self.context["request"].user.pk:
            return []
        return PendingCheckout(obj.unconfirmed, many=True).data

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
            "checkouts",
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


class ReturnedLine(s.ModelSerializer):
    line = s.UUIDField(source="original_id")
    sku = s.CharField(source="original.facts.sku")
    quantity = s.CharField()

    class Meta:
        model = ReturnItem
        fields = ("line", "sku", "quantity", "condition")


class Obligation(s.ModelSerializer):
    amount = s.CharField()
    method = s.CharField(source="original.method")
    paymentStatus = s.CharField(source="original.status")
    settlementStatus = s.SerializerMethodField()
    acceptedName = s.CharField(source="handover.actor.display_name", allow_null=True)
    acceptedBy = s.UUIDField(source="handover.actor_id", allow_null=True)
    acceptedAt = s.DateTimeField(source="handover.completed_at", allow_null=True)

    @extend_schema_field(
        s.ChoiceField(
            choices=[
                "awaiting_approval",
                "cancelled",
                "cash_settled",
                "mixed_blocked",
                "awaiting_external_settlement",
            ]
        )
    )
    def get_settlementStatus(self, obj):
        if obj.state == "approved":
            return (
                "awaiting_external_settlement"
                if obj.original.method in ("Card", "UPI")
                and obj.amount == obj.request.sale.document.total
                else "mixed_blocked"
            )
        return {
            "pending": "awaiting_approval",
            "settled": "cash_settled",
            "cancelled": "cancelled",
        }[obj.state]

    class Meta:
        model = RefundObligation
        fields = (
            "id",
            "original",
            "amount",
            "method",
            "state",
            "settlement",
            "handover",
            "paymentStatus",
            "settlementStatus",
            "acceptedName",
            "acceptedBy",
            "acceptedAt",
        )


class SaleReturnDetail(Review):
    items = ReturnedLine(source="lines", many=True)
    obligations = Obligation(many=True)
    originalShift = s.UUIDField(source="sale.shift_id")
    reviewedBy = s.UUIDField(source="decision.actor_id", allow_null=True)
    reviewedAt = s.DateTimeField(source="decision.completed_at", allow_null=True)
    transferable = s.SerializerMethodField()

    def get_transferable(self, obj) -> bool:
        entries = list(obj.obligations.all())
        return electronic_only(obj, entries) and not entries[0].handover_id

    total = s.CharField(source="sale.document.total")
    settlement = s.CharField(source="sale.status")
    condition = s.CharField(source="goods_condition")

    class Meta:
        model = SaleReturn
        fields = (
            *REVIEW_FIELDS,
            "sale",
            "condition",
            "settlement",
            "total",
            "originalShift",
            "reviewedBy",
            "reviewedAt",
            "items",
            "obligations",
            "transferable",
        )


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


class ReturnLimit(s.Serializer):
    line = s.UUIDField()
    sku = s.CharField()
    sold = s.CharField()
    pending = s.CharField()
    returned = s.CharField()
    remaining = s.CharField()
    allocations = ReceiptSplit(many=True)


class Receipt(SaleDetail):
    returnLimits = s.SerializerMethodField()

    @extend_schema_field(ReturnLimit(many=True))
    def get_returnLimits(self, obj):
        return ReturnLimit(list(return_limits(obj)), many=True).data

    snapshot = ReceiptBody(source="document.snapshot.body")

    class Meta(SaleDetail.Meta):
        fields = (*SaleDetail.Meta.fields, "snapshot", "returnLimits")


class PaymentDetail(s.ModelSerializer):
    amount = s.CharField()
    tendered = s.CharField()
    allocated = s.CharField(source="allocation.amount")
    reserved = s.CharField()
    refunded = s.CharField()
    remaining = s.SerializerMethodField()

    def get_remaining(self, obj) -> str:
        return str(obj.amount - obj.reserved - obj.refunded)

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
            "reserved",
            "refunded",
            "remaining",
            "document",
            "reference",
        )


class RefundDetail(s.ModelSerializer):
    amount = s.CharField()
    sale = s.UUIDField(source="original.sale_id")

    class Meta:
        model = Refund
        fields = ("id", "sale", "original", "amount", "request", "created_at")


class Reserve(StrictInput):
    balance = s.UUIDField()
    quantity = StockQuantity()
    version = s.IntegerField(min_value=1)


class IssueGrant(Decision):
    allocations = Reserve(many=True, min_length=1, max_length=100)


class GrantAction(OnShift):
    grant = s.UUIDField()


class Enroll(GrantAction):
    device = s.UUIDField()
    proof = s.RegexField("^[a-f0-9]{64}$")


class RecoveryCheck(GrantAction):
    fingerprints = s.ListField(child=s.RegexField("^[a-f0-9]{64}$"), max_length=100, min_length=1)
    proof = s.RegexField("^[a-f0-9]{64}$")


class Enrolled(Outcome):
    verificationKey = s.RegexField("^[a-f0-9]{64}$", required=False)


class GrantReview(GrantAction):
    action = s.ChoiceField(choices=["revoke", "investigate", "release"])
    reason = s.CharField(max_length=240)
    version = s.IntegerField(min_value=1)


class Manifest(GrantAction):
    fingerprints = s.ListField(child=s.RegexField("^[a-f0-9]{64}$"), max_length=100)
    total = Paise()
    proof = s.RegexField("^[a-f0-9]{64}$", required=False)


class LocalLine(StrictInput):
    allowance = s.UUIDField()
    quantity = StockQuantity()
    product = s.UUIDField()
    name = s.CharField(max_length=180, trim_whitespace=False)
    sku = s.CharField(max_length=80, trim_whitespace=False)
    version = s.IntegerField(min_value=1)
    variant = s.CharField(allow_blank=True, max_length=100, trim_whitespace=False)
    unit = s.CharField(max_length=24)
    serial = s.CharField(allow_null=True, max_length=100)
    batch = s.CharField(allow_null=True, max_length=80)
    expiry = s.DateField(allow_null=True)
    price = Paise()
    digest = s.RegexField("^[a-f0-9]{64}$")


class CashTender(StrictInput):
    id = s.UUIDField()
    method = s.ChoiceField(choices=["Cash"])
    amount = Paise(min_value=Decimal(1))
    tendered = Paise(min_value=Decimal(1))

    def validate(self, attrs):
        if attrs["tendered"] < attrs["amount"]:
            raise s.ValidationError("Enter sufficient cash.")
        return attrs


class LocalSale(Enroll):
    installation = s.UUIDField()
    operator = s.UUIDField()
    payloadVersion = s.ChoiceField(choices=[1])
    sequence = s.IntegerField(min_value=1, max_value=100)
    created = s.DateTimeField()
    lines = LocalLine(many=True, min_length=1, max_length=100)
    tender = CashTender()
    change = Paise()


class Issued(Outcome):
    pairing = s.CharField(required=False)


class SyncResult(Outcome):
    fingerprint = s.CharField()
    grant = s.UUIDField()
    sequence = s.IntegerField()
    amount = Paise()


class FeedResult(s.Serializer):
    evidence = s.CharField()
    signature = s.CharField()


class GrantState(s.Serializer):
    grant = s.UUIDField(allow_null=True)
    state = s.CharField()
    version = s.IntegerField(required=False)
    device = s.UUIDField(allow_null=True, required=False)
    enrolled = s.DateTimeField(allow_null=True, required=False)
    expires = s.DateTimeField(required=False)
    lastSync = s.DateTimeField(allow_null=True, required=False)
    manifest = s.JSONField(allow_null=True, required=False)
    allowances = s.ListField(child=s.DictField(), required=False)
    submissions = s.ListField(child=s.DictField(), required=False)
    reviews = s.ListField(child=s.DictField(), required=False)


class BalanceOption(s.Serializer):
    balance = s.UUIDField()
    version = s.IntegerField()
    available = s.CharField()
    sku = s.CharField()
    unit = s.CharField()
    batch = s.CharField(allow_blank=True)
    serial = s.CharField(allow_blank=True)

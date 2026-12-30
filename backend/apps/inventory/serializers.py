from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers as s

from apps.business.models import Site
from apps.commands.serializers import CommandInput, Scope, StrictInput
from apps.products.serializers import ExactDecimal

from .models import PHYSICAL, Balance, Movement, StockCount, Transfer, TransferDiscrepancy


@extend_schema_field(
    {
        "type": "string",
        "pattern": r"^[0-9]{1,14}(?:\.[0-9]{1,6})?$",
        "description": "Base-unit decimal string. Zero is only valid for a count or absolute correction. Adjustments may specify a configured alternate unit.",
    }
)
class StockQuantity(ExactDecimal):
    def __init__(self, *, allow_zero=False):
        super().__init__(
            max_digits=20,
            decimal_places=6,
            min_value=Decimal(0) if allow_zero else Decimal("0.000001"),
        )


class StockScope(Scope):
    site = s.UUIDField()


class StockDecision(CommandInput):
    context = StockScope()
    reason = s.CharField(max_length=240)


class Identification(StrictInput):
    batch = s.CharField(max_length=80, required=False)
    expiry = s.DateField(required=False)
    serial = s.CharField(max_length=100, required=False)


class Observation(StockDecision, Identification):
    sku = s.UUIDField()
    condition = s.ChoiceField(choices=PHYSICAL, default="sellable")
    expectedVersion = s.IntegerField(min_value=0, max_value=9223372036854775807)
    quantity = StockQuantity(allow_zero=True)


class Adjustment(Observation):
    kind = s.ChoiceField(choices=["opening", "in", "out", "set"])
    unit = s.CharField(max_length=24, required=False)


class QuantityInput(StockDecision):
    quantity = StockQuantity()


class Disposition(QuantityInput):
    target = s.ChoiceField(choices=[*PHYSICAL, "written_off"])


class TransferInput(QuantityInput):
    source = s.UUIDField()
    destination = s.UUIDField()
    expectedVersion = s.IntegerField(min_value=1, max_value=9223372036854775807)


class Reference(s.CharField):
    def to_internal_value(self, data):
        return super().to_internal_value(data).upper()


class TransferReceipt(QuantityInput):
    reference = Reference(max_length=80)


class CountEntry(Identification):
    sku = s.UUIDField()
    condition = s.ChoiceField(choices=PHYSICAL, default="sellable")
    expectedVersion = s.IntegerField(min_value=0, max_value=9223372036854775807)
    quantity = StockQuantity(allow_zero=True)
    note = s.CharField(max_length=240, required=False, allow_blank=True)


class CountSheet(StockDecision):
    lines = CountEntry(many=True, allow_empty=False, max_length=100)


class TransferEntry(StrictInput):
    source = s.UUIDField()
    quantity = StockQuantity()
    expectedVersion = s.IntegerField(min_value=1, max_value=9223372036854775807)
    unit = s.CharField(max_length=24, required=False)


class TransferSheet(StockDecision):
    destination = s.UUIDField()
    lines = TransferEntry(many=True, allow_empty=False, max_length=100)


class LineQuantity(StrictInput):
    line = s.UUIDField()
    quantity = StockQuantity()


class TransferApproval(StockDecision):
    lines = LineQuantity(many=True, allow_empty=False, max_length=100, required=False)


class ReceivedLine(LineQuantity):
    unit = s.CharField(max_length=24, required=False)


class TransferDelivery(StockDecision):
    reference = Reference(max_length=80)
    lines = ReceivedLine(many=True, allow_empty=False, max_length=100)


class DiscrepancyInput(QuantityInput):
    line = s.UUIDField()
    kind = s.ChoiceField(choices=["shortage", "damage", "excess"])


class SiteDetail(s.ModelSerializer):
    name = s.SerializerMethodField()

    def get_name(self, obj) -> str:
        return obj.branch.name + " · " + (obj.warehouse.name if obj.warehouse_id else "Shop")

    class Meta:
        model = Site
        fields = ("id", "name", "code", "branch", "warehouse")


class BalanceDetail(s.ModelSerializer):
    batch = s.CharField(source="lot.code", default="")
    serial = s.CharField(source="serial.code", default="")
    expiry = s.DateField(source="lot.expiry", default=None, allow_null=True)
    unit = s.CharField(source="sku.base_unit.code")
    code = s.CharField(source="sku.code")
    name = s.CharField(source="sku.product.name")
    eligible = s.SerializerMethodField()

    def get_eligible(self, obj) -> bool:
        return (
            obj.condition == "sellable" and obj.quantity > 0 and obj.sku.active and not obj.expired
        )

    class Meta:
        model = Balance
        fields = (
            "id",
            "site",
            "sku",
            "code",
            "name",
            "unit",
            "batch",
            "expiry",
            "serial",
            "condition",
            "quantity",
            "version",
            "eligible",
        )


class MovementDetail(s.ModelSerializer):
    actor = s.UUIDField(source="command.actor_id")
    condition = s.CharField(source="balance.condition")
    batch = s.CharField(source="balance.lot.code", default="")
    serial = s.CharField(source="balance.serial.code", default="")
    expiry = s.DateField(source="balance.lot.expiry", default=None, allow_null=True)
    site = s.UUIDField(source="balance.site_id")
    sku = s.UUIDField(source="balance.sku_id")
    baseUnit = s.CharField(source="balance.sku.base_unit.code")

    class Meta:
        model = Movement
        fields = (
            "id",
            "command",
            "actor",
            "created_at",
            "business_date",
            "balance",
            "site",
            "sku",
            "code",
            "batch",
            "expiry",
            "serial",
            "condition",
            "delta",
            "after",
            "version",
            "kind",
            "reason",
            "ordinal",
            "unit",
            "entered",
            "baseUnit",
            "conversion",
            "count",
            "transfer",
            "reference",
        )


class ReviewDetail(s.ModelSerializer):
    requestedBy = s.CharField(source="submitted.actor.display_name")
    reviewedBy = s.CharField(source="decided.actor.display_name", default="", allow_null=True)
    reviewedAt = s.DateTimeField(source="decided.completed_at", default=None, allow_null=True)
    requester = s.UUIDField(source="submitted.actor_id")
    reviewer = s.UUIDField(source="decided.actor_id", default=None, allow_null=True)


REVIEW_FIELDS = (
    "id",
    "version",
    "created_at",
    "state",
    "reason",
    "decision",
    "requestedBy",
    "reviewedBy",
    "reviewedAt",
    "requester",
    "reviewer",
)


class CountResult(s.ModelSerializer):
    balance = BalanceDetail()
    variance = s.SerializerMethodField()

    def get_variance(self, obj) -> str:
        return format(obj.observed - obj.expected, "f")

    class Meta:
        model = StockCount
        fields = (
            "id",
            "position",
            "balance",
            "expected",
            "expected_version",
            "observed",
            "variance",
            "note",
        )


class CountDetail(ReviewDetail):
    lines = CountResult(source="entries", many=True)
    balance = BalanceDetail()

    class Meta:
        model = StockCount
        fields = (*REVIEW_FIELDS, "lines", "balance", "expected", "observed", "expected_version")


class DiscrepancyDetail(s.ModelSerializer):
    reason = s.CharField(source="command.reason")
    actor = s.CharField(source="command.actor.display_name")

    class Meta:
        model = TransferDiscrepancy
        fields = ("id", "kind", "quantity", "actor", "reason", "created_at")


class TransferResult(s.ModelSerializer):
    source = BalanceDetail()
    enteredUnit = s.SerializerMethodField()
    dispatched = s.SerializerMethodField()
    approved = s.SerializerMethodField()
    discrepancies = DiscrepancyDetail(many=True)

    def get_approved(self, obj) -> str | None:
        if obj.approved is None and obj.state in ("pending", "cancelled"):
            return None
        return format(obj.approved or obj.requested, "f")

    def get_enteredUnit(self, obj) -> str:
        return obj.conversion.unit.code if obj.conversion_id else obj.source.sku.base_unit.code

    def get_dispatched(self, obj) -> str:
        return format(obj.in_transit + obj.received, "f")

    class Meta:
        model = Transfer
        fields = (
            "id",
            "position",
            "source",
            "expected_version",
            "entered",
            "enteredUnit",
            "requested",
            "approved",
            "dispatched",
            "in_transit",
            "received",
            "discrepancies",
        )


class TransferDetail(ReviewDetail):
    lines = TransferResult(source="entries", many=True)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if any(line.state == "dispatched" for line in instance.entries):
            data["state"] = "dispatched"
        return data

    source = BalanceDetail()

    class Meta:
        model = Transfer
        fields = (
            *REVIEW_FIELDS,
            "lines",
            "source",
            "destination",
            "expected_version",
            "requested",
            "received",
            "in_transit",
        )


class ReconciliationDetail(BalanceDetail):
    ledger = s.DecimalField(max_digits=30, decimal_places=6)
    legs = s.IntegerField()
    latest = s.DecimalField(max_digits=20, decimal_places=6)
    transit = s.DecimalField(max_digits=30, decimal_places=6)
    discrepancy = s.BooleanField()

    class Meta(BalanceDetail.Meta):
        fields = (*BalanceDetail.Meta.fields, "ledger", "legs", "latest", "transit", "discrepancy")

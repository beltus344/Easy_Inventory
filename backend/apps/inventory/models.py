from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.business.models import Entity

PHYSICAL = ("sellable", "quarantined", "damaged")
CONDITIONS = (*PHYSICAL, "transit", "written_off")


def quantity(**kwargs):
    return models.DecimalField(max_digits=20, decimal_places=6, **kwargs)


class Lot(Entity):
    sku = models.ForeignKey("products.SKU", on_delete=models.PROTECT)
    code = models.CharField(max_length=80)
    expiry = models.DateField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["sku", "code"], name="sku_batch")]

    def __str__(self):
        return self.code


class Serial(Entity):
    sku = models.ForeignKey("products.SKU", on_delete=models.PROTECT)
    code = models.CharField(max_length=100)
    lot = models.ForeignKey(Lot, null=True, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["sku", "code"], name="sku_serial")]

    def __str__(self):
        return self.code


class Balance(Entity):
    site = models.ForeignKey("business.Site", on_delete=models.PROTECT)
    sku = models.ForeignKey("products.SKU", on_delete=models.PROTECT)
    lot = models.ForeignKey(Lot, null=True, on_delete=models.PROTECT)
    serial = models.ForeignKey(Serial, null=True, on_delete=models.PROTECT)
    condition = models.CharField(max_length=16)
    version = models.PositiveBigIntegerField(default=1)
    quantity = quantity(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["site", "sku", "lot", "serial", "condition"],
                nulls_distinct=False,
                name="stock_bucket",
            ),
            models.UniqueConstraint(
                fields=["serial"],
                condition=Q(serial__isnull=False, quantity__gt=0),
                name="one_serial_custody",
            ),
            models.CheckConstraint(
                condition=Q(quantity__gte=0, condition__in=CONDITIONS, version__gt=0)
                & (Q(serial=None) | Q(quantity__in=[0, 1])),
                name="valid_stock",
            ),
        ]
        indexes = [models.Index(fields=["site", "condition", "sku"])]

    @property
    def expired(self):
        return bool(self.lot_id and self.lot.expiry and self.lot.expiry < timezone.localdate())

    def __str__(self):
        return f"{self.site_id} {self.sku_id} {self.condition}"


class Review(Entity):
    submitted = models.ForeignKey("commands.Command", on_delete=models.PROTECT, related_name="+")
    decided = models.ForeignKey(
        "commands.Command", null=True, on_delete=models.PROTECT, related_name="+"
    )
    version = models.PositiveBigIntegerField(default=1)
    reason = models.CharField(max_length=240)
    decision = models.CharField(max_length=240, blank=True)
    state = models.CharField(max_length=16, default="pending")

    class Meta:
        abstract = True

    def __str__(self):
        return f"{self.pk} {self.state}"


class StockCount(Review):
    position = models.PositiveSmallIntegerField(default=1)
    note = models.CharField(max_length=240, blank=True)
    balance = models.ForeignKey(Balance, on_delete=models.PROTECT)
    expected_version = models.PositiveBigIntegerField()
    expected = quantity()
    observed = quantity()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["submitted", "position"], name="count_position"),
            models.UniqueConstraint(fields=["submitted", "balance"], name="count_identity"),
            models.UniqueConstraint(
                fields=["balance"], condition=Q(state="pending"), name="one_pending_count"
            ),
            models.CheckConstraint(
                condition=Q(observed__gte=0, state__in=["pending", "reconciled", "cancelled"]),
                name="valid_count",
            ),
        ]


class Transfer(Review):
    position = models.PositiveSmallIntegerField(default=1)
    conversion = models.ForeignKey("products.UnitConversion", null=True, on_delete=models.PROTECT)
    entered = quantity(null=True)
    approved = quantity(null=True)
    source = models.ForeignKey(Balance, on_delete=models.PROTECT)
    destination = models.ForeignKey("business.Site", on_delete=models.PROTECT)
    expected_version = models.PositiveBigIntegerField()
    requested = quantity()
    received = quantity(default=0)
    in_transit = quantity(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["submitted", "position"], name="transfer_position"),
            models.UniqueConstraint(fields=["submitted", "source"], name="transfer_identity"),
            models.CheckConstraint(
                condition=Q(approved=None) | Q(approved__gt=0, approved__lte=F("requested")),
                name="transfer_approval_limit",
            ),
            models.CheckConstraint(
                condition=Q(requested__gt=0, received__gte=0, in_transit__gte=0)
                & (
                    Q(state__in=["pending", "approved", "cancelled"], received=0, in_transit=0)
                    | Q(
                        state="dispatched",
                        in_transit__gt=0,
                        received=Coalesce("approved", "requested") - F("in_transit"),
                    )
                    | Q(state="received", in_transit=0, received=Coalesce("approved", "requested"))
                ),
                name="transfer_conservation",
            ),
        ]


class TransferDiscrepancy(Entity):
    transfer = models.ForeignKey(Transfer, related_name="discrepancies", on_delete=models.PROTECT)
    command = models.OneToOneField("commands.Command", on_delete=models.PROTECT)
    kind = models.CharField(max_length=12)
    quantity = quantity()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=0, kind__in=["shortage", "damage", "excess"]),
                name="transfer_discrepancy_facts",
            )
        ]

    def __str__(self):
        return f"{self.transfer_id} {self.kind}"


class Movement(Entity):
    command = models.ForeignKey("commands.Command", on_delete=models.PROTECT)
    ordinal = models.PositiveIntegerField()
    balance = models.ForeignKey(Balance, on_delete=models.PROTECT)
    version = models.PositiveBigIntegerField()
    kind = models.CharField(max_length=24)
    delta = quantity()
    after = quantity()
    reason = models.CharField(max_length=240)
    business_date = models.DateField()
    code = models.CharField(max_length=80)
    unit = models.CharField(max_length=24)
    entered = quantity()
    conversion = models.ForeignKey("products.UnitConversion", null=True, on_delete=models.PROTECT)
    count = models.OneToOneField(StockCount, null=True, on_delete=models.PROTECT)
    transfer = models.ForeignKey(Transfer, null=True, on_delete=models.PROTECT)
    reference = models.CharField(max_length=80, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["balance", "version"], name="ledger_version"),
            models.UniqueConstraint(fields=["command", "ordinal"], name="ledger_leg"),
            models.UniqueConstraint(
                fields=["transfer", "reference"],
                condition=Q(kind="transfer_in"),
                name="transfer_delivery",
            ),
            models.CheckConstraint(
                condition=~Q(delta=0)
                & Q(after__gte=0, version__gt=1, ordinal__gt=0, entered__gte=0),
                name="valid_stock_effect",
            ),
        ]
        indexes = [models.Index(fields=["balance", "business_date", "version"])]

    def __str__(self):
        return f"{self.code} {self.kind} {self.delta}"

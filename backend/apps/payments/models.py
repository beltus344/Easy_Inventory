from django.db import models
from django.db.models import F, Q

from apps.business.models import Entity


class Payment(Entity):
    sale = models.ForeignKey("sales.Sale", related_name="payments", on_delete=models.PROTECT)
    method = models.CharField(max_length=4)
    amount = models.PositiveBigIntegerField()
    tendered = models.PositiveBigIntegerField()
    currency = models.CharField(max_length=3, default="INR")
    reference = models.CharField(max_length=40, blank=True)
    status = models.CharField(max_length=12)

    class Meta:
        ordering = ["-created_at", "pk"]
        constraints = [
            models.UniqueConstraint(fields=["sale", "method"], name="single_tender_method"),
            models.UniqueConstraint(
                fields=["method", "reference"], condition=~Q(reference=""), name="manual_reference"
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0, tendered__gte=F("amount"), currency="INR")
                & (
                    Q(method="Cash", reference="", status="retained")
                    | (
                        Q(method__in=["UPI", "Card"], tendered=F("amount"), status="unverified")
                        & ~Q(reference="")
                    )
                ),
                name="tender_facts",
            ),
        ]

    def __str__(self):
        return str(self.pk)


class Allocation(Entity):
    payment = models.OneToOneField(Payment, on_delete=models.PROTECT)
    document = models.ForeignKey("billing.Document", on_delete=models.PROTECT)
    amount = models.PositiveBigIntegerField()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="payment_allocated_positive")
        ]

    def __str__(self):
        return str(self.pk)


class Refund(Entity):
    original = models.OneToOneField(Payment, on_delete=models.PROTECT)
    request = models.OneToOneField("sales.SaleReturn", on_delete=models.PROTECT)
    amount = models.PositiveBigIntegerField()

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(amount__gt=0), name="refund_positive")]

    def __str__(self):
        return str(self.pk)


class CashMovement(Entity):
    shift = models.ForeignKey("pos.Shift", related_name="movements", on_delete=models.PROTECT)
    command = models.OneToOneField("commands.Command", on_delete=models.PROTECT)
    kind = models.CharField(max_length=12)
    delta = models.BigIntegerField()
    payment = models.OneToOneField(Payment, null=True, on_delete=models.PROTECT)
    refund = models.OneToOneField(Refund, null=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ["-created_at", "pk"]
        indexes = [models.Index(fields=["shift", "created_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["shift"], condition=Q(kind="opening"), name="drawer_opening"
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        kind__in=["sale", "collection"],
                        delta__gt=0,
                        payment__isnull=False,
                        refund=None,
                    )
                    | Q(kind="refund", delta__lt=0, refund__isnull=False, payment=None)
                    | (
                        Q(payment=None, refund=None)
                        & (
                            Q(kind="opening", delta__gte=0)
                            | Q(kind="deposit", delta__gt=0)
                            | Q(kind="withdrawal", delta__lt=0)
                            | (Q(kind="adjustment") & ~Q(delta=0))
                        )
                    )
                ),
                name="cash_movement_direction",
            ),
        ]

    def __str__(self):
        return f"{self.kind} {self.pk}"


class RefundObligation(Entity):
    """One reserved amount per original tender. Only an actual refund settles it."""

    request = models.ForeignKey(
        "sales.SaleReturn", related_name="obligations", on_delete=models.PROTECT
    )
    original = models.ForeignKey(Payment, on_delete=models.PROTECT)
    amount = models.PositiveBigIntegerField()
    state = models.CharField(max_length=12, default="pending")
    settlement = models.OneToOneField(Refund, null=True, on_delete=models.PROTECT)
    handover = models.OneToOneField("commands.Command", null=True, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["request", "original"], name="one_return_tender"),
            models.UniqueConstraint(
                fields=["original"], condition=~Q(state="cancelled"), name="one_full_obligation"
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0)
                & (
                    Q(state__in=["pending", "cancelled"], settlement=None, handover=None)
                    | Q(state="approved", settlement=None)
                    | Q(state="settled", settlement__isnull=False, handover=None)
                ),
                name="refund_evidence",
            ),
        ]

    def __str__(self):
        return f"{self.original_id} {self.state}"

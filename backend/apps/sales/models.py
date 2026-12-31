from django.db import models
from django.db.models import Q

from apps.business.models import Entity


class Sale(Entity):
    # The client cart UUID remains the sale UUID across retries.
    document = models.OneToOneField("billing.Document", on_delete=models.PROTECT)
    shift = models.ForeignKey("pos.Shift", on_delete=models.PROTECT)
    command = models.OneToOneField("commands.Command", on_delete=models.PROTECT)
    status = models.CharField(max_length=12)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-created_at", "pk"]
        indexes = [models.Index(fields=["shift", "created_at"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=["paid", "recorded"], version=1), name="sale_settlement"
            )
        ]

    def __str__(self):
        return str(self.pk)


class SaleReturn(Entity):
    sale = models.ForeignKey(Sale, on_delete=models.PROTECT, related_name="returns")
    shift = models.ForeignKey("pos.Shift", on_delete=models.PROTECT)
    submitted = models.OneToOneField("commands.Command", on_delete=models.PROTECT, related_name="+")
    decision = models.OneToOneField(
        "commands.Command", on_delete=models.PROTECT, related_name="+", null=True
    )
    state = models.CharField(max_length=16, default="pending")
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-created_at", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["sale"], condition=~Q(state="declined"), name="one_full_return"
            ),
            models.CheckConstraint(
                condition=Q(state="pending", decision=None)
                | Q(state__in=["refunded", "unsettled", "declined"], decision__isnull=False),
                name="returned_once",
            ),
        ]

    def __str__(self):
        return str(self.pk)


class ReturnItem(Entity):
    request = models.ForeignKey(SaleReturn, on_delete=models.PROTECT, related_name="lines")
    original = models.ForeignKey("billing.DocumentLine", on_delete=models.PROTECT)
    quantity = models.DecimalField(max_digits=20, decimal_places=6)
    condition = models.CharField(max_length=12)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="positive_return_quantity"),
            models.UniqueConstraint(fields=["request", "original"], name="original_receipt_item"),
            models.CheckConstraint(
                condition=Q(condition__in=["sellable", "quarantined", "damaged"]),
                name="returned_condition",
            ),
        ]

    def __str__(self):
        return str(self.pk)


class Allocation(Entity):
    """One issued lot/serial split or its exact return, backed by a ledger movement."""

    line = models.ForeignKey(
        "billing.DocumentLine", on_delete=models.PROTECT, related_name="allocations"
    )
    movement = models.OneToOneField("inventory.Movement", on_delete=models.PROTECT)
    original = models.OneToOneField("self", on_delete=models.PROTECT, null=True)
    returned = models.ForeignKey(ReturnItem, on_delete=models.PROTECT, null=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(original=None, returned=None)
                | Q(original__isnull=False, returned__isnull=False),
                name="linked_return_effect",
            )
        ]

    def __str__(self):
        return str(self.pk)

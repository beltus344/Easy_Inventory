from django.db import models
from django.db.models import F, Q

from apps.business.models import Entity


class Shift(Entity):
    operator = models.ForeignKey("accounts.User", on_delete=models.PROTECT)
    branch = models.ForeignKey("business.Branch", on_delete=models.PROTECT)
    terminal = models.ForeignKey("business.Terminal", on_delete=models.PROTECT)
    site = models.ForeignKey("business.Site", on_delete=models.PROTECT)
    currency = models.CharField(max_length=3, default="INR")
    opened = models.OneToOneField("commands.Command", on_delete=models.PROTECT, related_name="+")
    closing = models.OneToOneField(
        "commands.Command", on_delete=models.PROTECT, null=True, related_name="+"
    )
    reviewed = models.OneToOneField(
        "commands.Command", on_delete=models.PROTECT, null=True, related_name="+"
    )
    state = models.CharField(max_length=10, default="open")
    version = models.PositiveBigIntegerField(default=1)
    opening = models.PositiveBigIntegerField()
    expected = models.PositiveBigIntegerField(null=True)
    counted = models.PositiveBigIntegerField(null=True)
    notes = models.CharField(max_length=240, blank=True)
    closed_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-created_at", "pk"]
        indexes = [models.Index(fields=["site", "created_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["terminal"], condition=Q(closed_at=None), name="active_terminal_shift"
            ),
            models.UniqueConstraint(
                fields=["operator"], condition=Q(closed_at=None), name="active_operator_shift"
            ),
            models.CheckConstraint(
                condition=Q(currency="INR", version__gt=0, opening__lte=9007199254740991)
                & (
                    Q(
                        state="open",
                        closing=None,
                        expected=None,
                        counted=None,
                        closed_at=None,
                        reviewed=None,
                    )
                    | (
                        Q(closing__isnull=False, expected__isnull=False, counted__isnull=False)
                        & (
                            (
                                Q(state="pending", closed_at=None, reviewed=None)
                                & ~Q(counted=F("expected"))
                            )
                            | (
                                Q(
                                    state="closed",
                                    closed_at__gte=F("created_at"),
                                    closed_at__isnull=False,
                                )
                                & (Q(reviewed__isnull=False) | Q(counted=F("expected")))
                            )
                        )
                    )
                ),
                name="shift_close_evidence",
            ),
        ]

    def __str__(self):
        return f"{self.terminal_id}/{self.pk}"


class Cart(Entity):
    shift = models.ForeignKey(Shift, on_delete=models.PROTECT)
    customer = models.ForeignKey("customers.Customer", null=True, on_delete=models.PROTECT)
    lines = models.JSONField()
    state = models.CharField(max_length=10, default="held")
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-updated_at", "pk"]
        constraints = [
            models.CheckConstraint(
                condition=Q(state__in=["held", "resumed", "cancelled", "converted"], version__gt=0),
                name="pos_cart_state",
            )
        ]
        indexes = [models.Index(fields=["shift", "state"])]

    def __str__(self):
        return str(self.pk)


class Adjustment(Entity):
    shift = models.ForeignKey(Shift, on_delete=models.PROTECT)
    submitted = models.OneToOneField("commands.Command", on_delete=models.PROTECT, related_name="+")
    decision = models.OneToOneField(
        "commands.Command", on_delete=models.PROTECT, related_name="+", null=True
    )
    delta = models.BigIntegerField()
    state = models.CharField(max_length=10, default="pending")
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-created_at", "pk"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(delta=0)
                & (
                    Q(state="pending", decision=None)
                    | Q(state__in=["approved", "declined"], decision__isnull=False)
                ),
                name="drawer_decision",
            )
        ]

    def __str__(self):
        return str(self.pk)


class CheckoutAttempt(Entity):
    """The checkout command UUID fences a delayed submit after recovery."""

    shift = models.ForeignKey(Shift, on_delete=models.PROTECT, related_name="attempts")
    cart_id = models.UUIDField()
    prepared = models.OneToOneField(
        "commands.Command", null=True, on_delete=models.PROTECT, related_name="+"
    )
    resolution = models.OneToOneField(
        "commands.Command", null=True, on_delete=models.PROTECT, related_name="+"
    )
    outcome = models.CharField(max_length=10, blank=True)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["created_at", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["shift"],
                condition=Q(resolution=None, prepared__isnull=False),
                name="one_prepared_checkout",
            ),
            models.CheckConstraint(
                condition=Q(outcome="", resolution=None, version=1)
                | Q(
                    outcome__in=["saved", "conflict", "absent"], resolution__isnull=False, version=2
                ),
                name="checkout_resolution",
            ),
        ]

    def __str__(self):
        return str(self.pk)

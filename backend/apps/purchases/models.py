from django.db import models
from django.db.models import F, Q

from apps.business.models import Entity
from apps.inventory.models import Review, quantity


class PurchaseOrder(Review):
    site = models.ForeignKey("business.Site", on_delete=models.PROTECT)
    supplier = models.ForeignKey("suppliers.Supplier", on_delete=models.PROTECT)
    supplier_name = models.CharField(max_length=180)
    reference = models.CharField(max_length=80, unique=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(state__in=["pending", "approved", "partial", "received", "cancelled"]),
                name="order_state",
            )
        ]

    def __str__(self):
        return self.reference


class OrderLine(Entity):
    order = models.ForeignKey(PurchaseOrder, related_name="lines", on_delete=models.PROTECT)
    sku = models.ForeignKey("products.SKU", on_delete=models.PROTECT)
    code = models.CharField(max_length=80)
    unit = models.CharField(max_length=24)
    ordered = quantity()
    received = quantity(default=0)
    unit_paise = models.DecimalField(max_digits=16, decimal_places=0)
    tax_mode = models.CharField(max_length=10)
    tax_code = models.CharField(max_length=12, blank=True)
    gst = models.DecimalField(max_digits=9, decimal_places=6, null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["order", "sku"], name="order_article"),
            models.CheckConstraint(
                condition=Q(
                    ordered__gt=0, received__gte=0, received__lte=F("ordered"), unit_paise__gte=0
                ),
                name="receipt_limit",
            ),
        ]

    def __str__(self):
        return self.code


class Receipt(Entity):
    order = models.ForeignKey(PurchaseOrder, on_delete=models.PROTECT)
    supplier = models.ForeignKey("suppliers.Supplier", on_delete=models.PROTECT)
    command = models.OneToOneField("commands.Command", on_delete=models.PROTECT)
    reference = models.CharField(max_length=80)
    reason = models.CharField(max_length=240)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["supplier", "reference"], name="supplier_delivery")
        ]

    def __str__(self):
        return self.reference


class ReceiptLine(Entity):
    receipt = models.ForeignKey(Receipt, related_name="lines", on_delete=models.PROTECT)
    line = models.ForeignKey(OrderLine, on_delete=models.PROTECT)
    movement = models.OneToOneField("inventory.Movement", on_delete=models.PROTECT)

    def __str__(self):
        return str(self.movement_id)


class PurchaseReturn(Review):
    receipt = models.ForeignKey(Receipt, on_delete=models.PROTECT)
    reference = models.CharField(max_length=80, unique=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(state__in=["pending", "returned", "cancelled"]),
                name="purchase_return_state",
            )
        ]

    def __str__(self):
        return self.reference


class ReturnLine(Entity):
    request = models.ForeignKey(PurchaseReturn, on_delete=models.PROTECT, related_name="lines")
    original = models.ForeignKey(ReceiptLine, on_delete=models.PROTECT, related_name="returns")
    source = models.ForeignKey("inventory.Balance", on_delete=models.PROTECT)
    movement = models.OneToOneField("inventory.Movement", null=True, on_delete=models.PROTECT)
    quantity = quantity()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["request", "original"], name="return_original"),
            models.CheckConstraint(condition=Q(quantity__gt=0), name="positive_return"),
        ]

    def __str__(self):
        return f"{self.request_id} {self.original_id}"


class InvoiceMatch(Entity):
    draft = models.ForeignKey("billing.Document", on_delete=models.PROTECT)
    draft_version = models.PositiveBigIntegerField()
    reference = models.CharField(max_length=80)
    receipt = models.ForeignKey(Receipt, on_delete=models.PROTECT)
    command = models.OneToOneField("commands.Command", on_delete=models.PROTECT)
    version = models.PositiveBigIntegerField(default=1)
    matched = models.BooleanField()
    lines = models.JSONField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["draft", "draft_version", "receipt"], name="compare_draft_delivery"
            )
        ]

    def __str__(self):
        return self.reference

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.business.models import (
    DOCUMENT_KINDS,
    Branch,
    Entity,
    FiscalYear,
    Installation,
    NumberSeries,
    Registration,
)


class Document(Entity):
    installation = models.ForeignKey(Installation, on_delete=models.PROTECT)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    year = models.ForeignKey(FiscalYear, on_delete=models.PROTECT)
    registration = models.ForeignKey(Registration, on_delete=models.PROTECT, null=True)
    date = models.DateField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    kind = models.CharField(max_length=16)
    party = models.ForeignKey("customers.Party", on_delete=models.PROTECT, null=True)
    party_role = models.CharField(max_length=8, blank=True)
    reference = models.CharField(max_length=80)
    currency = models.CharField(max_length=3, default="INR")
    state = models.CharField(max_length=10, default="draft")
    original = models.ForeignKey("self", on_delete=models.PROTECT, null=True)
    version = models.PositiveBigIntegerField(default=1)
    series = models.ForeignKey(NumberSeries, on_delete=models.PROTECT, null=True)
    sequence = models.PositiveBigIntegerField(null=True)
    number = models.CharField(max_length=48, blank=True)
    finalized_at = models.DateTimeField(null=True)
    gross = models.PositiveBigIntegerField()
    discount = models.PositiveBigIntegerField()
    tax = models.PositiveBigIntegerField(null=True)
    taxable = models.PositiveBigIntegerField(null=True)
    total = models.PositiveBigIntegerField(null=True)

    class Meta:
        ordering = ["-date", "pk"]
        indexes = [models.Index(fields=["branch", "date", "kind"])]
        constraints = [
            models.UniqueConstraint(fields=["series", "sequence"], name="series_ordinal"),
            models.UniqueConstraint(fields=["series", "number"], name="series_number"),
            models.CheckConstraint(
                condition=Q(kind__in=DOCUMENT_KINDS, currency="INR", gross__gte=F("discount"))
                & ~Q(original=F("id")),
                name="document_identity",
            ),
            models.CheckConstraint(
                condition=Q(party=None, party_role="")
                | Q(party__isnull=False, party_role__in=("customer", "supplier")),
                name="document_party",
            ),
            models.CheckConstraint(
                condition=Q(tax=None, taxable=None, total=None)
                | Q(state="internal", taxable=0, tax=0)
                | Q(
                    tax__isnull=False,
                    taxable__isnull=False,
                    total__isnull=False,
                    total=F("taxable") + F("tax"),
                ),
                name="document_totals",
            ),
            models.CheckConstraint(
                condition=Q(state="draft", series=None, sequence=None, number="", finalized_at=None)
                | (
                    Q(
                        state="finalized",
                        series__isnull=False,
                        sequence__isnull=False,
                        sequence__gt=0,
                        finalized_at__isnull=False,
                    )
                    & ~Q(number="")
                )
                | Q(
                    state="internal",
                    kind="receipt",
                    series=None,
                    sequence=None,
                    number="",
                    finalized_at__isnull=False,
                    total__isnull=False,
                    tax=0,
                    discount=0,
                    total=F("gross"),
                    taxable=0,
                    taxable__isnull=False,
                    tax__isnull=False,
                ),
                name="document_number_state",
            ),
            models.CheckConstraint(
                condition=Q(state__in=["draft", "internal"]), name="document_issue_disabled"
            ),
        ]

    def __str__(self):
        return self.number or self.reference


class DocumentLine(Entity):
    document = models.ForeignKey(Document, related_name="lines", on_delete=models.PROTECT)
    line_no = models.PositiveSmallIntegerField()
    sku = models.ForeignKey("products.SKU", on_delete=models.PROTECT)
    unit = models.ForeignKey("products.Unit", on_delete=models.PROTECT)
    quantity = models.DecimalField(max_digits=20, decimal_places=6)
    rate = models.DecimalField(max_digits=24, decimal_places=8)
    gross = models.PositiveBigIntegerField()
    discount = models.PositiveBigIntegerField()
    tax = models.PositiveBigIntegerField(null=True)
    facts = models.JSONField()

    class Meta:
        ordering = ["line_no"]
        constraints = [
            models.UniqueConstraint(fields=["document", "line_no"], name="document_ordinal"),
            models.CheckConstraint(
                condition=Q(
                    line_no__gt=0,
                    quantity__gt=0,
                    rate__gte=0,
                    gross__gte=F("discount"),
                    gross=F("quantity") * F("rate"),
                ),
                name="document_line_values",
            ),
        ]

    def __str__(self):
        return f"{self.document_id}/{self.line_no}"


class Snapshot(Entity):
    document = models.OneToOneField(Document, on_delete=models.PROTECT)
    format_version = models.PositiveSmallIntegerField(default=1)
    body = models.JSONField()
    content_hash = models.CharField(max_length=64)

    def __str__(self):
        return str(self.document_id)

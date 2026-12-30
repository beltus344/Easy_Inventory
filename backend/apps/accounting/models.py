from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeOperators
from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Trim, Upper

from apps.business.models import Branch, Entity, FiscalYear, Master

KINDS = ("asset", "liability", "equity", "income", "expense")


class Account(Master):
    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=150)
    kind = models.CharField(max_length=12)
    parent = models.ForeignKey("self", null=True, related_name="children", on_delete=models.PROTECT)
    posting = models.BooleanField(default=False)
    controlled = models.BooleanField(default=False, editable=False)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(kind__in=KINDS) & ~Q(parent=F("id")), name="account_kind_parent"
            ),
            models.CheckConstraint(
                condition=Q(code=Upper(Trim("code"))) & ~Q(code="") & ~Q(name=""),
                name="account_identity",
            ),
        ]

    def __str__(self):
        return f"{self.code} · {self.name}"


class Period(Entity):
    year = models.ForeignKey(FiscalYear, on_delete=models.PROTECT)
    starts = models.DateField()
    ends = models.DateField()
    state = models.CharField(max_length=6, default="open")
    closed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    closed_at = models.DateTimeField(null=True)
    reason = models.CharField(max_length=200, blank=True)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-starts"]
        constraints = [
            models.CheckConstraint(condition=Q(ends__gt=F("starts")), name="positive_period"),
            models.CheckConstraint(
                condition=Q(state="open", closed_at=None, closed_by=None, reason="")
                | (
                    Q(state="closed", closed_at__isnull=False, closed_by__isnull=False)
                    & ~Q(reason="")
                ),
                name="period_closure",
            ),
            # One business per database. Native daterange uses [start, end).
            ExclusionConstraint(
                name="period_overlap",
                expressions=[
                    (
                        models.Func(
                            "starts", "ends", function="DATERANGE", output_field=DateRangeField()
                        ),
                        RangeOperators.OVERLAPS,
                    )
                ],
            ),
        ]

    def __str__(self):
        return f"{self.starts} to {self.ends}"


class Journal(Entity):
    period = models.ForeignKey(Period, on_delete=models.PROTECT)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    date = models.DateField()
    currency = models.CharField(max_length=3, default="INR")
    reference = models.CharField(max_length=80)
    description = models.CharField(max_length=500)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    source = models.ForeignKey("billing.Document", null=True, on_delete=models.PROTECT)
    reverses = models.OneToOneField("self", null=True, on_delete=models.PROTECT)
    state = models.CharField(max_length=6, default="draft")
    posted_at = models.DateTimeField(null=True)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["-date", "pk"]
        indexes = [models.Index(fields=["branch", "date"]), models.Index(fields=["period", "date"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(currency="INR") & ~Q(reverses=F("id")), name="journal_identity"
            ),
            models.CheckConstraint(
                condition=Q(state="draft", posted_at=None, reverses=None)
                | Q(state="posted", posted_at__isnull=False),
                name="journal_state",
            ),
            models.CheckConstraint(condition=Q(state="draft"), name="journal_posting_disabled"),
        ]

    def __str__(self):
        return self.reference


class JournalLine(Entity):
    journal = models.ForeignKey(Journal, related_name="lines", on_delete=models.PROTECT)
    line_no = models.PositiveSmallIntegerField()
    account = models.ForeignKey(Account, on_delete=models.PROTECT)
    side = models.CharField(max_length=6)
    amount = models.DecimalField(max_digits=16, decimal_places=0)

    class Meta:
        ordering = ["line_no"]
        constraints = [
            models.UniqueConstraint(fields=["journal", "line_no"], name="journal_ordinal"),
            models.CheckConstraint(
                condition=Q(
                    side__in=["debit", "credit"],
                    amount__gt=0,
                    amount__lte=9007199254740991,
                    line_no__gt=0,
                ),
                name="journal_amount",
            ),
        ]

    def __str__(self):
        return f"{self.journal_id}/{self.line_no}"

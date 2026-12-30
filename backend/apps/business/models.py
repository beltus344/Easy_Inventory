import uuid

from django.db import models
from django.db.models import Q


class Entity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Master(Entity):
    version = models.PositiveBigIntegerField(default=1)
    active = models.BooleanField(default=True, db_index=True)

    class Meta:
        abstract = True


class Installation(Entity):
    singleton = models.BooleanField(default=True, unique=True)
    legal_name = models.CharField(max_length=200, blank=True)
    display_name = models.CharField(max_length=120, blank=True)
    business_type = models.CharField(max_length=32, blank=True)
    address = models.CharField(max_length=500, blank=True)
    state = models.CharField(max_length=80, blank=True)
    phone = models.CharField(max_length=16, blank=True)
    email = models.EmailField(blank=True)
    logo = models.TextField(blank=True)
    currency = models.CharField(max_length=3, default="INR")
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    activation_digest = models.CharField(max_length=64, blank=True)
    claim_digest = models.CharField(max_length=64, blank=True)
    expires_at = models.DateTimeField(null=True)
    completed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(singleton=True), name="one_business"),
            models.CheckConstraint(
                condition=(
                    Q(completed_at__isnull=True, expires_at__isnull=False)
                    & (
                        (Q(activation_digest="") & ~Q(claim_digest=""))
                        | (Q(claim_digest="") & ~Q(activation_digest=""))
                    )
                )
                | (
                    Q(
                        completed_at__isnull=False,
                        expires_at__isnull=True,
                        activation_digest="",
                        claim_digest="",
                    )
                    & ~Q(legal_name="")
                    & ~Q(display_name="")
                    & ~Q(business_type="")
                    & ~Q(address="")
                    & ~Q(state="")
                    & ~Q(phone="")
                    & ~Q(email="")
                ),
                name="installation_lifecycle",
            ),
        ]

    def __str__(self):
        return self.display_name or "Pending installation"


class BusinessSettings(Entity):
    installation = models.OneToOneField(Installation, on_delete=models.PROTECT)
    tax_mode = models.CharField(max_length=12)
    payment = models.CharField(max_length=12)
    prefix = models.CharField(max_length=20)
    thermal = models.CharField(max_length=4)
    paper = models.CharField(max_length=2)
    footer = models.CharField(max_length=300, blank=True)

    def __str__(self):
        return f"Preferences for {self.installation}"


class Registration(Entity):
    installation = models.ForeignKey(Installation, on_delete=models.PROTECT)
    gstin = models.CharField(max_length=15, unique=True)
    state = models.CharField(max_length=80)

    def __str__(self):
        return self.gstin


class FiscalYear(Entity):
    installation = models.ForeignKey(Installation, on_delete=models.PROTECT)
    starts = models.DateField()
    ends = models.DateField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["installation", "starts"], name="unique_year_start"),
            models.CheckConstraint(condition=Q(ends__gt=models.F("starts")), name="valid_year"),
        ]

    def __str__(self):
        return f"Year from {self.starts}"


DOCUMENT_KINDS = (
    "invoice",
    "quotation",
    "proforma",
    "credit_note",
    "debit_note",
    "receipt",
    "challan",
)


class DocumentPolicy(Entity):
    installation = models.ForeignKey(Installation, on_delete=models.PROTECT)
    kind = models.CharField(max_length=16)
    paper = models.CharField(max_length=2)
    thermal = models.CharField(max_length=4)
    footer = models.CharField(max_length=300, blank=True)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["kind"]
        constraints = [
            models.UniqueConstraint(fields=["installation", "kind"], name="document_template"),
            models.CheckConstraint(
                condition=Q(
                    kind__in=DOCUMENT_KINDS, paper__in=["A4", "A5"], thermal__in=["58mm", "80mm"]
                ),
                name="document_layout",
            ),
        ]

    def __str__(self):
        return self.kind


class NumberSeries(Entity):
    year = models.ForeignKey(FiscalYear, on_delete=models.PROTECT)
    registration = models.ForeignKey(Registration, on_delete=models.PROTECT, null=True)
    kind = models.CharField(max_length=16)
    prefix = models.CharField(max_length=20)
    next_value = models.PositiveBigIntegerField(default=1, editable=False)
    version = models.PositiveBigIntegerField(default=1)

    class Meta:
        ordering = ["prefix", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["year", "registration", "kind"],
                nulls_distinct=False,
                name="one_series_per_scope",
            ),
            models.UniqueConstraint(
                fields=["year", "registration", "prefix"],
                nulls_distinct=False,
                name="unique_scope_prefix",
            ),
            models.CheckConstraint(
                condition=Q(
                    kind__in=DOCUMENT_KINDS, next_value__gt=0, prefix__regex=r"^[A-Z0-9_-]+$"
                ),
                name="series_identity",
            ),
        ]

    def __str__(self):
        return self.prefix


class Location(Entity):
    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=120)
    active = models.BooleanField(default=True)

    class Meta:
        abstract = True

    def __str__(self):
        return self.name


class Branch(Location):
    installation = models.ForeignKey(Installation, on_delete=models.PROTECT)
    city = models.CharField(max_length=80)
    state = models.CharField(max_length=80)
    address = models.CharField(max_length=500)
    registration = models.ForeignKey(Registration, on_delete=models.PROTECT, null=True)


class Warehouse(Location):
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["id", "branch"], name="warehouse_branch")]


class Site(Entity):
    code = models.CharField(max_length=32, unique=True)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    warehouse = models.OneToOneField(Warehouse, null=True, on_delete=models.PROTECT)
    active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["id", "branch"], name="site_branch"),
            models.UniqueConstraint(
                fields=["branch"], condition=Q(warehouse__isnull=True), name="one_shop_per_branch"
            ),
        ]

    def __str__(self):
        return self.code


class Terminal(Location):
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    sites = models.ManyToManyField(Site, through="TerminalSite")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["id", "branch"], name="terminal_branch")]


class TerminalSite(Entity):
    terminal = models.ForeignKey(Terminal, on_delete=models.PROTECT)
    site = models.ForeignKey(Site, on_delete=models.PROTECT)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    enabled = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["terminal", "site"], name="terminal_site_pair")
        ]

    def __str__(self):
        return f"{self.terminal} / {self.site}"

from django.conf import settings
from django.db import models
from django.db.models import Q


class Command(models.Model):
    """One sealed result per client UUID. No request bodies are stored."""

    id = models.UUIDField(primary_key=True, editable=False)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    installation = models.ForeignKey("business.Installation", on_delete=models.PROTECT)
    branch = models.ForeignKey("business.Branch", null=True, on_delete=models.PROTECT)
    terminal = models.ForeignKey("business.Terminal", null=True, on_delete=models.PROTECT)
    site = models.ForeignKey("business.Site", null=True, on_delete=models.PROTECT)
    other_site = models.ForeignKey(
        "business.Site", null=True, related_name="+", on_delete=models.PROTECT
    )
    operation = models.CharField(max_length=72)
    reason = models.CharField(max_length=240, blank=True, default="")
    required_actions = models.JSONField()
    payload_hash = models.CharField(max_length=64)
    schema_version = models.PositiveSmallIntegerField(default=1)
    state = models.CharField(max_length=12)
    http_status = models.PositiveSmallIntegerField()
    result = models.JSONField()
    created_at = models.DateTimeField()
    completed_at = models.DateTimeField()
    business_date = models.DateField()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(state="saved", http_status__in=[200, 201])
                    | Q(state="conflict", http_status__in=[409, 412])
                )
                & Q(schema_version__gt=0)
                & Q(completed_at__gte=models.F("created_at")),
                name="sealed_command",
            ),
            models.CheckConstraint(
                condition=Q(terminal=None) | Q(site__isnull=False, branch__isnull=False),
                name="command_terminal_scope",
            ),
        ]
        indexes = [
            models.Index(fields=["actor", "created_at"]),
            models.Index(fields=["site", "business_date"]),
        ]

    def __str__(self):
        return f"{self.operation} {self.pk}"

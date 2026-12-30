import uuid
from contextvars import ContextVar

from django.conf import settings
from django.db import models

location_actor = ContextVar("location_actor", default=(None, None))


class AuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    command = models.ForeignKey("commands.Command", null=True, on_delete=models.PROTECT)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT)
    request_id = models.UUIDField(db_index=True)
    action = models.CharField(max_length=64)
    entity = models.CharField(max_length=64)
    entity_id = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    def __str__(self):
        return f"{self.action} ({self.request_id})"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError("Audit events are append-only.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError("Audit events are append-only.")


def record(request, action, target=None, *, actor=None, command=None):
    if actor is None and request is not None and request.user.is_authenticated:
        actor = request.user
    return AuditEvent.objects.create(
        command=command,
        actor=actor,
        request_id=request.request_id if request is not None else uuid.uuid4(),
        action=action,
        entity=target._meta.label_lower if target else "session",
        entity_id=str(target.pk) if target else "",
    )

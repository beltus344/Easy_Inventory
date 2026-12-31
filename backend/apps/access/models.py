from django.conf import settings
from django.db import models

from apps.business.models import Branch, Entity, Warehouse


class BranchAccess(Entity):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["user", "branch"], name="assigned_branch")]
        verbose_name_plural = "branch access"


class WarehouseAccess(Entity):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT)
    warehouse = models.ForeignKey(Warehouse, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "warehouse"], name="assigned_warehouse")
        ]
        verbose_name_plural = "warehouse access"


class TerminalAccess(Entity):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    terminal = models.ForeignKey("business.Terminal", on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "terminal"], name="assigned_terminal")
        ]

    def __str__(self):
        return f"{self.user_id}/{self.terminal_id}"

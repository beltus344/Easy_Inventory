from django.apps import AppConfig
from django.db.models.signals import post_save


def location_changed(sender, instance, created, raw, **kwargs):
    if raw:
        return
    from .models import location_actor, record

    request, actor = location_actor.get()
    record(
        request,
        f"{sender._meta.model_name}.{'created' if created else 'changed'}",
        instance,
        actor=actor,
    )


class AuditConfig(AppConfig):
    name = "apps.audit"

    def ready(self):
        for model in ("Branch", "Warehouse", "Site", "Terminal", "TerminalSite"):
            post_save.connect(location_changed, sender="business." + model)

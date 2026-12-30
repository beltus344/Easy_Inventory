from rest_framework import serializers

from apps.audit.models import AuditEvent

from .models import Command


class StrictInput(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict) and set(data) - self.fields.keys():
            raise serializers.ValidationError({"fields": "Unexpected input fields."})
        return super().to_internal_value(data)


class Scope(StrictInput):
    branch = serializers.UUIDField()
    site = serializers.UUIDField(required=False)
    terminal = serializers.UUIDField(required=False)


class CommandInput(StrictInput):
    commandId = serializers.UUIDField()
    context = Scope(required=False)


class ArchiveInput(CommandInput):
    version = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=200)


class Outcome(serializers.Serializer):
    commandId = serializers.UUIDField()
    resourceId = serializers.UUIDField()
    version = serializers.IntegerField()
    status = serializers.CharField()
    postedAt = serializers.DateTimeField()
    auditId = serializers.UUIDField()


class CommandStatus(serializers.ModelSerializer):
    class Meta:
        model = Command
        fields = ("id", "operation", "state", "result", "http_status", "created_at", "completed_at")


class Event(serializers.ModelSerializer):
    class Meta:
        model = AuditEvent
        fields = (
            "id",
            "command",
            "actor",
            "request_id",
            "action",
            "entity",
            "entity_id",
            "created_at",
        )

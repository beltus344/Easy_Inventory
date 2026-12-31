from uuid import UUID

from rest_framework import serializers

from apps.accounts.models import User
from apps.accounts.serializers import EmailInput

from .policy import ROLES


class Assignment(serializers.Serializer):
    roles = serializers.ListField(child=serializers.ChoiceField(choices=ROLES), allow_empty=False)
    branches = serializers.ListField(child=serializers.UUIDField(), allow_empty=False)
    terminals = serializers.ListField(child=serializers.UUIDField(), required=False)
    warehouses = serializers.ListField(child=serializers.UUIDField())

    def validate(self, attrs):
        for field in ("roles", "branches", "warehouses", "terminals"):
            if field not in attrs:
                continue
            if len(attrs[field]) != len(set(attrs[field])):
                raise serializers.ValidationError({field: "Duplicate assignment."})
        if "Employee" in attrs["roles"] and len(attrs["roles"]) > 1:
            raise serializers.ValidationError(
                {"roles": "Employee self-service must be assigned alone."}
            )
        return attrs


class AccessChange(Assignment):
    version = serializers.IntegerField(min_value=1)
    active = serializers.BooleanField()


class NewUser(EmailInput, Assignment):
    name = serializers.CharField(max_length=120)
    password = serializers.CharField(write_only=True, max_length=256, trim_whitespace=False)


class UserDetails(serializers.ModelSerializer):
    name = serializers.CharField(source="display_name")
    active = serializers.BooleanField(source="is_active")
    version = serializers.IntegerField(source="auth_epoch")
    roles = serializers.SlugRelatedField(
        many=True, read_only=True, source="groups", slug_field="name"
    )
    branches = serializers.SerializerMethodField()
    warehouses = serializers.SerializerMethodField()

    terminals = serializers.SerializerMethodField()

    def get_terminals(self, obj) -> list[UUID]:
        return [grant.terminal_id for grant in obj.terminalaccess_set.all()]

    def get_branches(self, obj) -> list[UUID]:
        return [grant.branch_id for grant in obj.branchaccess_set.all()]

    def get_warehouses(self, obj) -> list[UUID]:
        return [grant.warehouse_id for grant in obj.warehouseaccess_set.all()]

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "name",
            "active",
            "version",
            "roles",
            "branches",
            "warehouses",
            "terminals",
        )


class RoleInfo(serializers.Serializer):
    name = serializers.CharField()


class PermissionInfo(serializers.Serializer):
    codename = serializers.CharField()
    name = serializers.CharField()

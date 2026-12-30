from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers


def check_password_policy(password, user):
    try:
        validate_password(password, user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError({"password": exc.messages}) from exc


class EmailInput(serializers.Serializer):
    email = serializers.EmailField(max_length=254)

    def validate_email(self, email):
        return email.lower()


class LoginInput(EmailInput):
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)


class ResetInput(LoginInput):
    token = serializers.CharField(write_only=True, max_length=128)


class ChangeInput(serializers.Serializer):
    old = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)


class Identity(serializers.Serializer):
    id = serializers.UUIDField()
    email = serializers.EmailField()
    name = serializers.CharField(source="display_name")
    role = serializers.CharField()
    roles = serializers.ListField(child=serializers.CharField())
    permissions = serializers.ListField(child=serializers.CharField())
    actions = serializers.ListField(child=serializers.CharField())


class Ok(serializers.Serializer):
    ok = serializers.BooleanField()

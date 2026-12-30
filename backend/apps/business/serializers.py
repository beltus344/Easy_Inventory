import base64
import binascii
from datetime import date

from rest_framework import serializers

from apps.accounts.models import User
from apps.accounts.serializers import check_password_policy

from .models import Branch, Warehouse


def validate_image(value):
    if not value:
        return value
    header, _, data = value.partition(",")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise serializers.ValidationError("Invalid image.") from exc
    types = {
        "data:image/png;base64": raw.startswith(b"\x89PNG\r\n\x1a\n"),
        "data:image/jpeg;base64": raw.startswith(b"\xff\xd8\xff"),
        "data:image/webp;base64": raw.startswith(b"RIFF") and raw[8:12] == b"WEBP",
    }
    if not types.get(header) or len(raw) > 500000:
        raise serializers.ValidationError("Use a PNG, JPEG or WebP up to 500 KB.")
    return value


class Status(serializers.Serializer):
    complete = serializers.BooleanField()
    claimed = serializers.BooleanField()


class Claim(serializers.Serializer):
    token = serializers.CharField(max_length=128, write_only=True)


class Setup(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    legalName = serializers.CharField(max_length=200)
    businessType = serializers.ChoiceField(
        choices=[
            "Retail",
            "Supermarket",
            "Wholesale",
            "Warehouse",
            "Restaurant",
            "Cafe",
            "Hotel",
            "Other",
        ]
    )
    image = serializers.CharField(required=False, allow_blank=True, max_length=666700, default="")
    address = serializers.CharField(max_length=500)
    phone = serializers.RegexField(r"^\+?[0-9]{10,13}$")
    email = serializers.EmailField(max_length=254)
    registration = serializers.ChoiceField(choices=["Registered", "Unregistered"])
    gstin = serializers.RegexField(
        r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$",
        required=False,
        allow_blank=True,
        default="",
    )
    state = serializers.CharField(max_length=80)
    yearStart = serializers.DateField()
    currency = serializers.ChoiceField(choices=["INR"])
    zone = serializers.ChoiceField(choices=["Asia/Kolkata"])
    taxMode = serializers.ChoiceField(choices=["Inclusive", "Exclusive"])
    branchName = serializers.CharField(max_length=120)
    city = serializers.CharField(max_length=80)
    warehouseName = serializers.CharField(max_length=120)
    terminalName = serializers.CharField(max_length=120)
    payment = serializers.ChoiceField(choices=["Cash", "UPI", "Card"])
    prefix = serializers.RegexField(r"^[a-zA-Z0-9/-]{1,20}$")
    thermal = serializers.ChoiceField(choices=["58mm", "80mm"])
    paper = serializers.ChoiceField(choices=["A4", "A5"])
    footer = serializers.CharField(max_length=300, allow_blank=True, required=False, default="")
    ownerName = serializers.CharField(max_length=120)
    ownerEmail = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, max_length=256, trim_whitespace=False)

    def validate_yearStart(self, value: date):
        try:
            value.replace(year=value.year + 1)
        except ValueError as exc:
            raise serializers.ValidationError("Select a valid annual boundary.") from exc
        return value

    validate_image = staticmethod(validate_image)

    def validate(self, attrs):
        if bool(attrs["gstin"]) != (attrs["registration"] == "Registered"):
            raise serializers.ValidationError(
                {"gstin": "Provide GSTIN only for a registered business."}
            )
        attrs["ownerEmail"] = attrs["ownerEmail"].lower()
        check_password_policy(
            attrs["password"], User(email=attrs["ownerEmail"], display_name=attrs["ownerName"])
        )
        return attrs


class BranchInfo(serializers.ModelSerializer):
    shop = serializers.UUIDField(allow_null=True)

    class Meta:
        model = Branch
        fields = ("id", "name", "code", "city", "state", "shop")


class WarehouseInfo(serializers.ModelSerializer):
    site = serializers.UUIDField(source="site.pk")

    class Meta:
        model = Warehouse
        fields = ("id", "name", "code", "branch", "site")

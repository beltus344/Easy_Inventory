from decimal import Decimal

from rest_framework import serializers

from apps.commands.serializers import CommandInput
from apps.products.serializers import ExactDecimal

from .models import Customer


class PartnerInput(CommandInput):
    code = serializers.RegexField(r"^[A-Za-z0-9][A-Za-z0-9_/-]{0,39}$", required=False)
    name = serializers.CharField(max_length=180)
    phone = serializers.RegexField(r"^\+?[0-9]{10,13}$")
    email = serializers.EmailField(required=False, allow_blank=True)
    gstin = serializers.RegexField(
        r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$", required=False, allow_blank=True
    )
    address = serializers.CharField(max_length=500, required=False, allow_blank=True)

    def validate_email(self, value):
        return value.lower()

    def validate_phone(self, value):
        return value.removeprefix("+")

    def validate_code(self, value):
        return value.upper()


class CustomerInput(PartnerInput):
    shipping = serializers.CharField(max_length=500, required=False, allow_blank=True)
    pricing = serializers.ChoiceField(choices=["Retail", "Wholesale"], required=False)
    discount = ExactDecimal(max_digits=9, decimal_places=6, max_value=Decimal(100), required=False)


class PartnerDetail(serializers.ModelSerializer):
    name = serializers.CharField(source="party.name")
    phone = serializers.CharField(source="party.phone")
    email = serializers.EmailField(source="party.email", allow_blank=True)
    gstin = serializers.CharField(source="party.gstin", allow_blank=True)
    address = serializers.SerializerMethodField()

    def get_address(self, obj) -> str:
        return next(
            (r.address for r in obj.party.locations if r.kind in ("billing", "business")), ""
        )


class CustomerDetail(PartnerDetail):
    pricing = serializers.CharField(source="price_list.code", allow_null=True)
    shipping = serializers.SerializerMethodField()

    def get_shipping(self, obj) -> str:
        return next((r.address for r in obj.party.locations if r.kind == "shipping"), "")

    class Meta:
        model = Customer
        fields = (
            "id",
            "code",
            "name",
            "phone",
            "email",
            "gstin",
            "address",
            "shipping",
            "pricing",
            "discount",
            "active",
            "version",
        )

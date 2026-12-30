from decimal import Decimal

from rest_framework import serializers

from apps.accounting.serializers import BranchScope
from apps.business.models import DOCUMENT_KINDS, DocumentPolicy, NumberSeries
from apps.commands.serializers import CommandInput, StrictInput
from apps.products.serializers import ExactDecimal, Paise

from .models import Document, DocumentLine


class LayoutInput(CommandInput):
    kind = serializers.ChoiceField(choices=DOCUMENT_KINDS)
    paper = serializers.ChoiceField(choices=("A4", "A5"))
    thermal = serializers.ChoiceField(choices=("58mm", "80mm"))
    footer = serializers.CharField(max_length=300, allow_blank=True)


class LayoutDetail(serializers.ModelSerializer):
    class Meta:
        model = DocumentPolicy
        fields = ("id", "kind", "paper", "thermal", "footer", "version")


class SeriesInput(CommandInput):
    kind = serializers.ChoiceField(choices=DOCUMENT_KINDS)
    year = serializers.UUIDField()
    prefix = serializers.RegexField(r"^[A-Z0-9_-]{1,20}$")
    context = BranchScope()
    scope = serializers.ChoiceField(choices=("business", "registration"))


class SeriesDetail(serializers.ModelSerializer):
    class Meta:
        model = NumberSeries
        fields = ("id", "year", "registration", "kind", "prefix", "next_value", "version")


class ItemInput(StrictInput):
    sku = serializers.UUIDField()
    quantity = ExactDecimal(max_digits=20, decimal_places=6, min_value=Decimal("0.000001"))
    rate = Paise()
    discount = Paise()


class DocumentInput(CommandInput):
    context = BranchScope()
    year = serializers.UUIDField()
    date = serializers.DateField()
    kind = serializers.ChoiceField(choices=DOCUMENT_KINDS)
    reference = serializers.CharField(max_length=80)
    customer = serializers.UUIDField(allow_null=True)
    supplier = serializers.UUIDField(allow_null=True)
    lines = ItemInput(many=True, min_length=1, max_length=100)

    def validate(self, attrs):
        if attrs["customer"] and attrs["supplier"]:
            raise serializers.ValidationError("Choose either a customer or a supplier.")
        return attrs


class LineDetail(serializers.ModelSerializer):
    rate = serializers.DecimalField(max_digits=16, decimal_places=0)
    gross = serializers.CharField()
    discount = serializers.CharField()
    tax = serializers.CharField(allow_null=True)

    class Meta:
        model = DocumentLine
        fields = ("line_no", "sku", "quantity", "unit", "rate", "gross", "discount", "tax", "facts")


class DocumentDetail(serializers.ModelSerializer):
    lines = LineDetail(many=True)
    customer = serializers.UUIDField(source="party.customer.pk", allow_null=True)
    supplier = serializers.UUIDField(source="party.supplier.pk", allow_null=True)
    gross = serializers.CharField()
    discount = serializers.CharField()
    tax = serializers.CharField(allow_null=True)
    total = serializers.CharField(allow_null=True)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for role in ("customer", "supplier"):
            if instance.party_role != role:
                data[role] = None
        return data

    class Meta:
        model = Document
        fields = (
            "id",
            "branch",
            "year",
            "date",
            "kind",
            "reference",
            "state",
            "currency",
            "customer",
            "supplier",
            "gross",
            "discount",
            "tax",
            "total",
            "version",
            "lines",
        )

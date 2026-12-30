from rest_framework import serializers

from apps.customers.serializers import PartnerDetail, PartnerInput
from apps.customers.views import Partners

from .models import Supplier


class SupplierInput(PartnerInput):
    terms_days = serializers.IntegerField(
        required=False, allow_null=True, min_value=0, max_value=2147483647
    )


class SupplierDetail(PartnerDetail):
    class Meta:
        model = Supplier
        fields = (
            "id",
            "code",
            "name",
            "phone",
            "email",
            "gstin",
            "address",
            "terms_days",
            "active",
            "version",
        )


class Suppliers(Partners):
    def validate_archive(self, obj):
        from apps.commands.services import Conflict
        from apps.purchases.models import PurchaseReturn

        if PurchaseReturn.objects.filter(receipt__supplier=obj, state="pending").exists():
            raise Conflict("in_use", "Resolve open supplier returns before archiving.")

        if obj.purchaseorder_set.filter(state__in=["pending", "approved", "partial"]).exists():
            raise Conflict("in_use", "Resolve open purchases before archiving.")

    grant = "supplier"
    queryset = Supplier.objects.all()
    serializer_class = SupplierDetail
    input_class = SupplierInput

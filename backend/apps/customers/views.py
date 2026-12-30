from uuid import uuid4

from django.db.models import Prefetch, Q
from rest_framework.exceptions import PermissionDenied

from apps.commands.services import Conflict, lock_key
from apps.commands.views import Editable
from apps.products.models import PriceList

from .models import Customer, Party, PartyAddress
from .serializers import CustomerDetail, CustomerInput


class Partners(Editable):
    order_fields = {"name": "party__name", "code": "code", "phone": "party__phone"}
    search_fields = ["code", "party__name", "party__phone", "party__email", "party__gstin"]

    def get_queryset(self):
        return (
            super()
            .get_queryset()
            .filter(party__active=True)
            .select_related("party")
            .prefetch_related(
                Prefetch(
                    "party__addresses",
                    queryset=PartyAddress.objects.filter(active=True),
                    to_attr="locations",
                )
            )
        )

    def before_write(self):
        lock_key("directory:contacts")

    def persist(self, obj, data):
        party = obj.party if obj else Party()
        if (
            obj
            and hasattr(party, "supplier")
            and hasattr(party, "customer")
            and not {"supplier_write", "customer_write"} <= self.grants
        ):
            raise PermissionDenied()
        for key in ("name", "phone", "email", "gstin"):
            if key in data:
                setattr(party, key, data.pop(key))
        match = Q(phone=party.phone, name__iexact=party.name)
        if party.email:
            match |= Q(email=party.email)
        if party.gstin:
            match |= Q(gstin=party.gstin)
        if Party.objects.filter(match).exclude(pk=party.pk).exists():
            raise Conflict(
                "duplicate_contact", "Matching contact already exists. Review the existing record."
            )
        if obj:
            party.version += 1
        party.save()
        for key, kind in (
            ("address", "billing" if self.grant == "customer" else "business"),
            ("shipping", "shipping"),
        ):
            if key in data:
                address = data.pop(key)
                previous = party.addresses.filter(kind=kind, active=True).first()
                if previous and previous.address == address:
                    continue
                if previous:
                    previous.active = False
                    previous.version += 1
                    previous.save()
                if address:
                    PartyAddress.objects.create(party=party, kind=kind, address=address)
        if not obj:
            obj = self.queryset.model(
                party=party, code=self.grant[0].upper() + "-" + uuid4().hex[:12].upper()
            )
        for field, value in data.items():
            setattr(obj, field, value)
        obj.save()
        return obj, []


class Customers(Partners):
    grant = "customer"
    queryset = Customer.objects.select_related("price_list")
    serializer_class = CustomerDetail
    input_class = CustomerInput

    def required(self, values, creating, archive):
        grants = super().required(values, creating, archive)
        if (
            "pricing" in values and (not creating or values["pricing"] != "Retail")
        ) or "discount" in values:
            grants.add("price_write")
        return grants

    def persist(self, obj, data):
        if "pricing" in data or not obj:
            data["price_list"] = PriceList.objects.get(
                code=data.pop("pricing", "Retail"), active=True
            )
        return super().persist(obj, data)

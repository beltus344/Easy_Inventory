from django.db import models
from django.db.models import Q

from apps.business.models import Master


class Party(Master):
    name = models.CharField(max_length=180, db_index=True)
    phone = models.CharField(max_length=16, db_index=True)
    email = models.EmailField(blank=True, db_index=True)
    gstin = models.CharField(max_length=15, blank=True, db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["phone", "name"], name="party_contact"),
            models.UniqueConstraint(fields=["gstin"], condition=~Q(gstin=""), name="party_gstin"),
        ]

    def __str__(self):
        return self.name


class PartyAddress(Master):
    party = models.ForeignKey(Party, related_name="addresses", on_delete=models.PROTECT)
    kind = models.CharField(max_length=10)
    address = models.CharField(max_length=500)
    state_code = models.CharField(max_length=3, blank=True)
    postal_code = models.CharField(max_length=12, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["party", "kind"], condition=Q(active=True), name="current_party_address"
            )
        ]

    def __str__(self):
        return f"{self.party_id} {self.kind}"


class Customer(Master):
    party = models.OneToOneField(Party, on_delete=models.PROTECT)
    code = models.CharField(max_length=40, unique=True)
    price_list = models.ForeignKey("products.PriceList", null=True, on_delete=models.PROTECT)
    discount = models.DecimalField(max_digits=9, decimal_places=6, default=0)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(discount__gte=0, discount__lte=100), name="customer_discount"
            )
        ]

    def __str__(self):
        return self.code

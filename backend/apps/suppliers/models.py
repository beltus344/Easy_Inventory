from django.db import models

from apps.business.models import Master


class Supplier(Master):
    party = models.OneToOneField("customers.Party", on_delete=models.PROTECT)
    code = models.CharField(max_length=40, unique=True)
    terms_days = models.PositiveIntegerField(null=True)

    def __str__(self):
        return self.code

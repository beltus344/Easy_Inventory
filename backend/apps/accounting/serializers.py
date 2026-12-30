from decimal import Decimal

from rest_framework import serializers

from apps.business.models import FiscalYear
from apps.commands.serializers import CommandInput, StrictInput
from apps.products.serializers import Paise

from .models import KINDS, Account, Journal, JournalLine, Period


class AccountInput(CommandInput):
    code = serializers.RegexField(r"^[A-Za-z0-9_-]{1,32}$")
    name = serializers.CharField(max_length=150)
    kind = serializers.ChoiceField(choices=KINDS)
    posting = serializers.BooleanField()
    parent = serializers.UUIDField(allow_null=True, required=False)

    def validate_code(self, value):
        return value.upper()


class AccountDetail(serializers.ModelSerializer):
    class Meta:
        model = Account
        fields = (
            "id",
            "code",
            "name",
            "kind",
            "posting",
            "controlled",
            "parent",
            "active",
            "version",
        )


class YearDetail(serializers.ModelSerializer):
    class Meta:
        model = FiscalYear
        fields = ("id", "starts", "ends")


class PeriodInput(CommandInput):
    year = serializers.UUIDField()
    starts = serializers.DateField()
    ends = serializers.DateField()


class PeriodDetail(serializers.ModelSerializer):
    class Meta:
        model = Period
        fields = (
            "id",
            "year",
            "starts",
            "ends",
            "state",
            "closed_at",
            "closed_by",
            "reason",
            "version",
        )


class BranchScope(StrictInput):
    branch = serializers.UUIDField()


class EntryInput(StrictInput):
    account = serializers.UUIDField()
    side = serializers.ChoiceField(choices=("debit", "credit"))
    amount = Paise(min_value=Decimal(1))


class JournalInput(CommandInput):
    context = BranchScope()
    date = serializers.DateField()
    period = serializers.UUIDField()
    reference = serializers.CharField(max_length=80)
    description = serializers.CharField(max_length=500)
    lines = EntryInput(many=True, min_length=2, max_length=100)


class EntryDetail(serializers.ModelSerializer):
    class Meta:
        model = JournalLine
        fields = ("line_no", "account", "side", "amount")


class JournalDetail(serializers.ModelSerializer):
    lines = EntryDetail(many=True)

    class Meta:
        model = Journal
        fields = (
            "id",
            "date",
            "branch",
            "reference",
            "period",
            "description",
            "currency",
            "state",
            "actor",
            "version",
            "lines",
        )

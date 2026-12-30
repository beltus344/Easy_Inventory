from decimal import Decimal

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.business.models import FiscalYear
from apps.commands.services import Conflict

from .models import Account, Journal, JournalLine, Period


def save_account(account, values):
    if account and account.controlled:
        raise Conflict("controlled", "System accounts cannot be edited.")
    account = account or Account()
    for name in ("code", "name", "kind", "posting"):
        if name in values:
            setattr(account, name, values[name])
    if "parent" in values:
        account.parent_id = values["parent"]
    if account.children.filter(active=True).exists() and (
        account.posting or account.children.filter(active=True).exclude(kind=account.kind).exists()
    ):
        raise ValidationError({"parent": "A parent must group accounts of its own class."})
    if account.journalline_set.exists() and (
        not account.posting
        or "kind" in values
        and Account.objects.get(pk=account.pk).kind != account.kind
    ):
        raise Conflict(
            "referenced", "Retain the classification and eligibility of a referenced account."
        )
    seen = {account.id}
    parent = account.parent_id
    while parent:
        node = Account.objects.filter(
            pk=parent, active=True, kind=account.kind, posting=False
        ).first()
        if not node or parent in seen:
            raise ValidationError(
                {"parent": "Select an active group of the same class outside this subtree."}
            )
        seen.add(parent)
        parent = node.parent_id
    account.save()
    return account


def create_period(values):
    year = FiscalYear.objects.select_for_update().filter(pk=values["year"]).first()
    start, end = values["starts"], values["ends"]
    if not year or not year.starts <= start < end <= year.ends:
        raise ValidationError(
            {"ends": "Enter a positive interval within the financial year. End is exclusive."}
        )
    if Period.objects.filter(starts__lt=end, ends__gt=start).exists():
        raise Conflict("overlap", "This interval overlaps another accounting period.")
    return Period.objects.create(year=year, starts=start, ends=end)


def close_period(period, actor, reason):
    if period.state != "open":
        raise Conflict("closed", "This period is already closed.")
    if period.journal_set.filter(state="draft").exists():
        raise Conflict("drafts", "Unresolved journal drafts prevent closure.")
    period.state = "closed"
    period.closed_at = timezone.now()
    period.closed_by = actor
    period.reason = reason
    period.save()
    return period


def save_journal(journal, values, actor, branch):
    rows = values.pop("lines")
    period = (
        Period.objects.select_for_update().filter(pk=values.pop("period"), state="open").first()
    )
    if not period or not period.starts <= values["date"] < period.ends:
        raise ValidationError({"period": "Choose an open period containing the transaction date."})
    if journal:
        if journal.state != "draft" or journal.period.state != "open":
            raise Conflict("locked", "This journal is locked.")
        journal.lines.all().delete()
    else:
        journal = Journal(branch=branch)
    ids = {row["account"] for row in rows}
    accounts = (
        Account.objects.filter(pk__in=ids, active=True, controlled=False, posting=True)
        .select_for_update()
        .order_by("pk")
    )
    if len(ids) < 2 or len(accounts) != len(ids):
        raise ValidationError({"lines": "Choose at least two distinct active posting accounts."})
    debit = sum((r["amount"] for r in rows if r["side"] == "debit"), Decimal(0))
    credit = sum((r["amount"] for r in rows if r["side"] == "credit"), Decimal(0))
    if debit != credit or debit <= 0 or debit > 9007199254740991:
        raise ValidationError(
            {"lines": "Debits must equal credits within the supported paise range."}
        )
    journal.actor = actor
    journal.period = period
    for key in ("date", "reference", "description"):
        setattr(journal, key, values[key])
    journal.save()
    JournalLine.objects.bulk_create(
        [
            JournalLine(
                journal=journal,
                line_no=i,
                account_id=row["account"],
                side=row["side"],
                amount=row["amount"],
            )
            for i, row in enumerate(rows, 1)
        ]
    )
    return journal

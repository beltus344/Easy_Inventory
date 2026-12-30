from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import pytest
from conftest import Browser
from django.contrib.auth.models import Group
from django.db import IntegrityError, connection, connections, transaction
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from apps.access.models import BranchAccess, WarehouseAccess
from apps.accounting.models import Account, Journal, JournalLine, Period
from apps.audit.models import AuditEvent
from apps.billing.models import Document, DocumentLine, Snapshot
from apps.billing.services import _seal_estimate, allocate
from apps.business.models import Branch, FiscalYear, Installation, NumberSeries
from apps.commands.models import Command
from apps.customers.models import Party
from apps.products.models import SKU

CHART = "accounting/accounts"
PERIODS = "accounting/periods"
JOURNALS = "accounting/journal-drafts"
DOCS = "billing/drafts"
SERIES = "billing/series"
LAYOUT = "billing/settings"


def write(client, path, data, *, version=None, key=None, method="post"):
    uid = str(key or uuid4())
    headers = {"HTTP_IDEMPOTENCY_KEY": uid, "HTTP_X_CSRFTOKEN": client.cookies["csrftoken"].value}
    if version:
        headers["HTTP_IF_MATCH"] = str(version)
    return getattr(client, method)(
        "/api/v2/" + path + "/", {"commandId": uid, **data}, format="json", **headers
    )


def create(client, path, data):
    result = write(client, path, data)
    assert result.status_code == 201, result.json()
    return result.json()["resourceId"]


def get(client, path):
    result = client.get("/api/v2/" + path + "/")
    assert result.status_code == 200, result.json()
    return result.json()


def setup_books(browser):
    year = str(FiscalYear.objects.get().pk)
    period = create(browser, PERIODS, dict(year=year, starts="2026-04-01", ends="2026-05-01"))
    entries = []
    for code, kind, side in (("100", "asset", "debit"), ("400", "income", "credit")):
        account = create(browser, CHART, dict(name=kind, code=code, kind=kind, posting=True))
        entries.append(dict(account=account, side=side, amount="12501"))
    return dict(
        period=period,
        date="2026-04-20",
        reference="D1",
        description="Draft",
        lines=entries,
        context={"branch": str(Branch.objects.get().pk)},
    )


def estimate(browser):
    sku = create(
        browser,
        "products",
        dict(name="Rice", sku="001", unit="kg", price="1200", gst="5", taxMode="Inclusive"),
    )
    customer = create(
        browser,
        "customers",
        dict(name="Customer", phone="9000000000", address="Billing", shipping="Shipping"),
    )
    return dict(
        context={"branch": str(Branch.objects.get().pk)},
        year=str(FiscalYear.objects.get().pk),
        date="2026-04-21",
        kind="quotation",
        reference="D2",
        customer=customer,
        supplier=None,
        lines=[dict(sku=sku, quantity="0.250", rate="1200", discount="10")],
    )


def series_data():
    return dict(
        context={"branch": str(Branch.objects.get().pk)},
        year=str(FiscalYear.objects.get().pk),
        kind="quotation",
        prefix="TEST",
        scope="business",
    )


def test_orm_hierarchy_and_period_retention(browser, owner):
    parent = Account.objects.create(code="A", name="Group", kind="asset")
    child = Account.objects.create(code="B", name="Child", kind="asset", parent=parent)
    for change in [{"parent": child}, {"kind": "equity"}, {"posting": True}]:
        with pytest.raises(IntegrityError), transaction.atomic():
            Account.objects.filter(pk=parent.pk).update(**change)
    period = Period.objects.create(
        starts="2026-04-01", ends="2026-05-01", year=FiscalYear.objects.get()
    )
    url = PERIODS + "/" + str(period.pk) + "/close"
    assert write(browser, url, dict(version=1, reason="Reviewed")).status_code == 200
    with pytest.raises(IntegrityError), transaction.atomic():
        Period.objects.all().delete()


def test_chart_hierarchy(browser, owner):
    group = dict(code="A", name="Assets", kind="asset", posting=False)
    root = create(browser, CHART, group)
    child = create(browser, CHART, {**group, "code": "B", "parent": root})
    for patch in [{"parent": child}, {"parent": root}, {"kind": "expense"}, {"posting": True}]:
        assert (
            write(browser, CHART + "/" + root, patch, method="patch", version=1).status_code == 400
        )
    assert (
        write(browser, CHART + "/" + root + "/archive", dict(version=1, reason="Old")).status_code
        == 409
    )
    assert write(browser, CHART, {**group, "code": "a"}).status_code == 409
    assert (
        write(
            browser, CHART + "/" + child, dict(name="Group"), version=1, method="patch"
        ).status_code
        == 200
    )
    assert get(browser, CHART + "/" + child)["name"] == "Group"


def test_period_boundaries_and_close(browser, owner):
    journal = setup_books(browser)
    args = dict(year=str(FiscalYear.objects.get().pk), starts="2026-05-01", ends="2026-06-01")
    create(browser, PERIODS, args)
    assert write(browser, PERIODS, {**args, "starts": "2026-04-25"}).status_code == 409
    for ends in ("2026-04-30", "2026-05-01", "2027-04-02"):
        assert write(browser, PERIODS, {**args, "ends": ends}).status_code == 400
    with pytest.raises(IntegrityError), transaction.atomic():
        Period.objects.create(year=FiscalYear.objects.get(), starts="2026-04-20", ends="2026-06-02")
    assert write(browser, JOURNALS, {**journal, "date": "2026-05-01"}).status_code == 400
    url = PERIODS + "/" + journal["period"] + "/close"
    assert write(browser, url, dict(version=1, reason="End")).status_code == 200
    assert write(browser, JOURNALS, journal).status_code == 400
    with pytest.raises(IntegrityError), transaction.atomic():
        Period.objects.filter(pk=journal["period"]).update(
            state="open", closed_by=None, closed_at=None, reason=""
        )


@pytest.mark.parametrize("amount", ["0", "-1", "12.01", "12500", 9000, 1.5, "9007199254740992"])
def test_invalid_debits(browser, owner, amount):
    journal = setup_books(browser)
    journal["lines"][0]["amount"] = amount
    assert write(browser, JOURNALS, journal).status_code == 400
    assert not Journal.objects.exists()


def test_journal_draft_replay_audit_and_rollback(browser, owner, monkeypatch):
    journal = setup_books(browser)
    key = uuid4()
    with monkeypatch.context() as patch:

        def fail(*args, **kwargs):
            raise RuntimeError("Audit failure")

        patch.setattr(AuditEvent.objects, "bulk_create", fail)
        with pytest.raises(RuntimeError):
            write(browser, JOURNALS, journal, key=key)
    assert not Journal.objects.exists() and not Command.objects.filter(id=key).exists()
    first = write(browser, JOURNALS, journal, key=key)
    assert first.status_code == 201, first.json()
    assert write(browser, JOURNALS, journal, key=key).json() == first.json()
    assert write(browser, JOURNALS, {**journal, "reference": "B"}, key=key).status_code == 409
    path = JOURNALS + "/" + first.json()["resourceId"]
    assert get(browser, path)["lines"][0]["amount"] == "12501"
    assert (
        write(
            browser, path, {**journal, "description": "Revised"}, version=1, method="put"
        ).status_code
        == 200
    )
    assert write(browser, path, journal, version=1, method="put").status_code == 412
    assert (
        write(
            browser, PERIODS + "/" + journal["period"] + "/close", dict(version=1, reason="close")
        ).status_code
        == 409
    )
    assert Journal.objects.count() == 1 and JournalLine.objects.count() == 2
    assert AuditEvent.objects.filter(command_id=key, actor=owner).count() == 1
    assert get(browser, "accounting/audit")["count"] >= 5 and get(browser, "audit")["count"] == 0
    assert write(browser, JOURNALS, {**journal, "state": "posted"}).status_code == 400
    assert write(browser, "accounting/journals", journal).status_code == 404
    with pytest.raises(ProtectedError):
        Account.objects.first().delete()
    with pytest.raises(IntegrityError), transaction.atomic():
        Journal.objects.update(state="posted", posted_at=timezone.now())


def test_billing_decimal_and_config(browser, owner):
    data = estimate(browser)
    for changes in [
        dict(quantity="0.0001"),
        dict(quantity="0.001", rate="101"),
        dict(discount="301"),
        dict(rate=10.50),
    ]:
        assert (
            write(browser, DOCS, {**data, "lines": [{**data["lines"][0], **changes}]}).status_code
            == 400
        )
    path = DOCS + "/" + create(browser, DOCS, data)
    output = get(browser, path)
    assert output["gross"] == "300" and output["discount"] == "10"
    assert output["tax"] is None and output["total"] is None
    assert output["lines"][0]["facts"]["ratePercent"] == "5.000000"
    assert (
        write(browser, path, {**data, "reference": "Updated"}, method="put", version=1).status_code
        == 200
    )
    assert get(browser, path)["reference"] == "Updated"
    assert not Document.objects.get().number
    assert write(browser, "invoices/issue", data).status_code == 404
    policy = dict(kind="quotation", paper="A5", thermal="58mm", footer="Thank you")
    layout = LAYOUT + "/" + create(browser, LAYOUT, policy)
    assert (
        write(browser, layout, {**policy, "paper": "A4"}, method="put", version=1).status_code
        == 200
    )
    assert get(browser, layout)["version"] == 2
    series = create(browser, SERIES, series_data())
    assert write(browser, SERIES, series_data()).status_code == 409
    with pytest.raises(IntegrityError), transaction.atomic():
        _seal_estimate(Document.objects.get().id, series)
    assert NumberSeries.objects.get().next_value == 1
    assert not Snapshot.objects.exists()
    assert AuditEvent.objects.filter(action="finance.layout.updated").exists()


@pytest.mark.parametrize(
    "role",
    [
        "Super Admin",
        "Business Owner",
        "Business Admin",
        "Accountant",
        "Inventory Manager",
        "Manager",
        "Cashier",
        "Employee",
    ],
)
def test_financial_permissions(browser, owner, role):
    owner.groups.set([Group.objects.get(name=role)])
    manage = role in {"Super Admin", "Business Owner"}
    drafts = manage or role in {"Business Admin", "Accountant"}
    identity = browser.get("/api/v1/auth/session/").json()
    for path in [CHART, PERIODS, JOURNALS, DOCS, SERIES, LAYOUT, "accounting/audit"]:
        allowed = manage if path in (SERIES, LAYOUT, "accounting/audit") else drafts
        assert browser.get("/api/v2/" + path + "/").status_code == (200 if allowed else 403)
    assert ("billing" in identity["permissions"]) == drafts
    assert ("accounting" in identity["permissions"]) == drafts
    assert write(
        browser, CHART, dict(name="Own", kind="asset", code="X", posting=False)
    ).status_code == (201 if manage else 403)


def test_branch_isolation(browser, owner):
    journal = setup_books(browser)
    key = uuid4()
    uid = write(browser, JOURNALS, journal, key=key).json()["resourceId"]
    doc = create(browser, DOCS, estimate(browser))
    other = Branch.objects.create(
        installation=Installation.objects.get(),
        code="B",
        name="B",
        city="city",
        address="addr",
        state="state",
    )
    WarehouseAccess.objects.filter(user=owner).delete()
    BranchAccess.objects.filter(user=owner).update(branch=other)
    for path, pk in [(JOURNALS, uid), (DOCS, doc)]:
        assert get(browser, path)["count"] == 0
        assert browser.get("/api/v2/" + path + "/" + pk + "/").status_code == 404
        assert browser.get("/api/v2/" + path + "/", journal["context"]).status_code == 403
    assert write(browser, JOURNALS, journal, key=key).status_code == 403
    assert browser.get("/api/v2/commands/" + str(key) + "/").status_code == 403


def test_sealed_history_guards(browser, owner):
    # Only this rollback-only test transaction simulates a future approved transition.
    assert (
        connection.settings_dict["NAME"] == "test_easy_inventory_dev" and connection.in_atomic_block
    )
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute("ALTER TABLE accounting_journal DROP CONSTRAINT journal_posting_disabled")
        cursor.execute("ALTER TABLE billing_document DROP CONSTRAINT document_issue_disabled")
        cursor.execute("SET CONSTRAINTS ALL DEFERRED")
    create(browser, JOURNALS, setup_books(browser))
    debit = JournalLine.objects.get(side="debit")
    JournalLine.objects.filter(pk=debit.pk).update(amount=12500)
    with pytest.raises(IntegrityError), transaction.atomic():
        Journal.objects.update(state="posted", posted_at=timezone.now())
    JournalLine.objects.filter(pk=debit.pk).update(amount=12501)
    Journal.objects.update(state="posted", posted_at=timezone.now())
    doc = create(browser, DOCS, estimate(browser))
    series = create(browser, SERIES, series_data())
    snapshot = _seal_estimate(doc, series)
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
    body = snapshot.body
    assert body["party"]["addresses"] == {"billing": "Billing", "shipping": "Shipping"}
    assert body["lines"][0]["sku"] == "001" and body["number"] == "TEST-1"
    SKU.objects.update(code="OTHER")
    Installation.objects.update(display_name="Changed")
    Party.objects.update(name="Changed")
    assert Snapshot.objects.get().body == body
    for attempt in [
        lambda: Journal.objects.update(description="overwrite"),
        lambda: JournalLine.objects.update(amount=1),
        lambda: JournalLine.objects.all().delete(),
        lambda: DocumentLine.objects.update(gross=25),
        lambda: Document.objects.update(number="B"),
        lambda: Snapshot.objects.update(body={}),
        lambda: Snapshot.objects.all().delete(),
        lambda: NumberSeries.objects.update(next_value=1),
    ]:
        with pytest.raises(IntegrityError), transaction.atomic():
            attempt()


@pytest.mark.django_db(transaction=True)
def test_parallel_series_and_commands(browser, owner):
    series = create(browser, SERIES, series_data())
    request = setup_books(browser)
    barrier = Barrier(2)
    key = uuid4()

    def attempt():
        try:
            client = Browser()
            client.cookies.update(browser.cookies)
            barrier.wait(timeout=10)
            with transaction.atomic():
                _, value = allocate(series)
            response = write(client, JOURNALS, request, key=key)
            return value, response.status_code, response.json()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = [job.result() for job in [pool.submit(attempt), pool.submit(attempt)]]
    assert sorted(row[0] for row in results) == [1, 2]
    assert results[0][1:] == results[1][1:] and results[0][1] == 201
    assert Journal.objects.count() == 1 and NumberSeries.objects.get().next_value == 3
    assert AuditEvent.objects.filter(command_id=key).count() == 1

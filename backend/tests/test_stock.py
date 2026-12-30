from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from threading import Barrier
from uuid import uuid4

import pytest
from conftest import Browser
from django.db import IntegrityError, connections, transaction
from django.db.models import Sum
from django.utils import timezone
from test_catalog import read, write

from apps.access.models import WarehouseAccess
from apps.accounting.models import Journal
from apps.audit.models import AuditEvent
from apps.billing.models import Document
from apps.business.models import Site
from apps.commands.models import Command
from apps.customers.models import Party
from apps.inventory.models import Balance, Movement, StockCount, Transfer
from apps.products.models import SKU, Product, TaxRate, Unit, UnitConversion
from apps.purchases.models import PurchaseOrder, Receipt
from apps.suppliers.models import Supplier

ADJUST = "inventory/adjustments"
COUNT = "inventory/counts"
TRANSFER = "inventory/transfers"
BALANCE = "inventory/balances"


@pytest.fixture
def shop(owner):
    return Site.objects.get(warehouse=None)


@pytest.fixture
def depot(owner):
    return Site.objects.get(warehouse__isnull=False)


@pytest.fixture
def article(owner):
    return SKU.objects.create(
        product=Product.objects.create(name="Rice"),
        code="RICE",
        base_unit=Unit.objects.get(code="kg"),
    )


@pytest.fixture
def manager(shop, depot, browser, password):
    email = "manager@example.invalid"
    data = dict(
        email=email,
        password=password,
        name="Reviewer",
        roles=["Manager"],
        branches=[str(shop.branch_id)],
        warehouses=[str(depot.warehouse_id)],
    )
    assert browser.send("v2/users", data).status_code == 201
    other = Browser()
    assert other.auth("login", email=email, password=password).status_code == 200
    return other


def post(client, site, path, version=None, *, key=None, status=201, **data):
    key = str(key or uuid4())
    headers = {"HTTP_X_CSRFTOKEN": client.cookies["csrftoken"].value, "HTTP_IDEMPOTENCY_KEY": key}
    if version is not None:
        headers["HTTP_IF_MATCH"] = str(version)
    payload = {
        "commandId": key,
        "context": {"branch": str(site.branch_id), "site": str(site.pk)},
        "reason": "Checked delivery",
        **data,
    }
    res = client.post("/api/v2/" + path + "/", payload, format="json", **headers)
    if status is None:
        return res.status_code
    assert res.status_code == status, res.json()
    return res.json()


def opening(article, quantity="5"):
    return dict(sku=str(article.pk), quantity=quantity, kind="opening", expectedVersion=0)


def check_projection():
    for b in Balance.objects.all():
        total = Decimal(0)
        version = 1
        for effect in b.movement_set.order_by("version"):
            total += effect.delta
            version += 1
            assert effect.after == total >= 0 and effect.version == version
            assert AuditEvent.objects.filter(
                command=effect.command, entity_id=str(effect.pk)
            ).exists()
        assert b.quantity == total and b.version == version
    assert not Journal.objects.exists() and not Document.objects.exists()


def test_opening_adjustment_precision_and_immutability(browser, shop, article):
    data = opening(article)
    for amount in (1, 0.2, "1e2", "-1", "0.0001", "1.0000001"):
        post(browser, shop, ADJUST, status=400, **{**data, "quantity": amount})
    post(browser, shop, ADJUST, status=400, reason=" ", **data)
    key = uuid4()
    result = post(browser, shop, ADJUST, key=key, **data)
    assert result == post(browser, shop, ADJUST, key=key, **data)
    assert (
        post(browser, shop, ADJUST, key=key, status=409, **opening(article, "4"))["code"]
        == "duplicate_mismatch"
    )
    post(browser, shop, ADJUST, status=409, **data)
    assert Balance.objects.get().version == 2
    take = {**data, "kind": "out", "expectedVersion": 2}
    post(browser, shop, ADJUST, status=409, **{**take, "quantity": "5.001"})
    post(browser, shop, ADJUST, **take)
    post(browser, shop, ADJUST, status=412, **take)
    post(browser, shop, ADJUST, status=409, **{**data, "expectedVersion": 3})
    post(browser, shop, ADJUST, status=409, condition="damaged", **data)
    for table, changes in [(Movement, {"reason": "edit"}), (Balance, {"quantity": 1})]:
        with pytest.raises(IntegrityError), transaction.atomic():
            table.objects.update(**changes)
    with pytest.raises(IntegrityError), transaction.atomic():
        Movement.objects.all().delete()
    assert read(browser, "inventory/movements")["count"] == 2
    assert (
        write(browser, f"products/{article.pk}", {"tracking": "batch"}, version=1).status_code
        == 409
    )
    check_projection()


def test_exact_conversions_and_six_places(browser, article, shop):
    article.base_unit = Unit.objects.create(code="micro", dimension="mass", scale=6)
    article.save()
    conversion = UnitConversion.objects.create(
        sku=article,
        unit=Unit.objects.get(code="g"),
        numerator=1,
        denominator=1000000,
        valid_from=timezone.now(),
    )
    post(browser, shop, ADJUST, unit="g", **opening(article, "1"))
    move = Movement.objects.get()
    assert move.delta == Decimal("0.000001") and move.conversion == conversion and move.entered == 1
    post(
        browser,
        shop,
        ADJUST,
        sku=str(article.pk),
        quantity="0.123456",
        kind="set",
        expectedVersion=2,
    )
    assert Balance.objects.get().quantity == Decimal("0.123456")
    check_projection()


def test_count_drift_and_independence(browser, manager, shop, article):
    count = dict(sku=str(article.pk), quantity="2", expectedVersion=0)
    result = post(browser, shop, COUNT, **count)
    url = COUNT + "/" + result["resourceId"]
    post(browser, shop, url + "/reconcile", 1, status=403)
    post(browser, shop, ADJUST, **{**count, "kind": "in", "expectedVersion": 1})
    post(manager, shop, url + "/reconcile", 1, status=412)
    post(browser, shop, url + "/cancel", 1, status=200)
    result = post(browser, shop, COUNT, **{**count, "quantity": "3", "expectedVersion": 2})
    url = COUNT + "/" + result["resourceId"] + "/reconcile"
    post(manager, shop, url, 1, status=200)
    post(manager, shop, url, 2, status=409)
    assert read(browser, COUNT)["results"][0]["state"] == "reconciled"
    assert Balance.objects.get().quantity == 3 and StockCount.objects.count() == 2
    check_projection()


def test_tracked_custody_expiry_and_disposition(browser, shop, depot, article):
    article.tracking = "both"
    article.expiry_tracking = True
    article.save()
    today = timezone.localdate()
    data = {
        **opening(article, "1"),
        "serial": "A1",
        "batch": "LOT",
        "expiry": str(today + timedelta(days=2)),
    }
    for k in ["serial", "batch", "expiry"]:
        post(browser, shop, ADJUST, status=400, **{n: v for n, v in data.items() if n != k})
    post(browser, shop, ADJUST, status=400, **{**data, "quantity": "0.5"})
    post(browser, shop, ADJUST, **data)
    post(browser, depot, ADJUST, status=409, **data)
    post(browser, depot, ADJUST, status=409, **{**data, "expiry": str(today)})
    old = {**data, "serial": "A2", "batch": "PAST", "expiry": str(today - timedelta(days=1))}
    post(browser, shop, ADJUST, status=409, **old)
    post(browser, shop, ADJUST, condition="quarantined", **old)
    assert read(browser, BALANCE, {"eligible": "true"})["count"] == 1
    url = f"{BALANCE}/{Balance.objects.get(condition='quarantined').pk}/disposition"
    post(browser, shop, url, 2, status=409, quantity="1", target="sellable")
    post(browser, shop, url, 2, status=200, quantity="1", target="written_off")
    assert Balance.objects.get(condition="written_off").quantity == 1
    check_projection()


def request_transfer(browser, shop, depot, article):
    result = post(browser, shop, ADJUST, **opening(article))
    return dict(
        source=result["resourceId"], destination=str(depot.pk), quantity="5", expectedVersion=2
    )


def test_dispatch_partial_transfer_and_scope(browser, manager, owner, shop, depot, article):
    data = request_transfer(browser, shop, depot, article)
    post(browser, shop, TRANSFER, status=400, **{**data, "destination": str(shop.pk)})
    key = uuid4()
    result = post(browser, shop, TRANSFER, key=key, **data)
    url = TRANSFER + "/" + result["resourceId"]
    post(browser, shop, url + "/approve", 1, status=403)
    post(manager, shop, url + "/approve", 1, status=200)
    assert Movement.objects.count() == 1
    post(browser, shop, url + "/dispatch", 2, status=200)
    assert Balance.objects.get(condition="transit").quantity == 5
    assert (
        write(
            browser, f"products/{article.pk}/archive", {"reason": "Old", "version": 1}
        ).status_code
        == 409
    )
    post(browser, shop, url + "/receive", 3, status=404, quantity="1", reference="DEL")
    post(browser, depot, url + "/receive", 3, status=200, quantity="2", reference="DEL")
    post(browser, depot, url + "/receive", 4, status=409, quantity="1", reference="del")
    post(browser, depot, url + "/receive", 4, status=409, quantity="4", reference="DEL2")
    assert Transfer.objects.get().in_transit == 3
    post(browser, depot, url + "/receive", 4, status=200, quantity="3", reference="DEL2")
    assert Transfer.objects.get().state == "received"
    assert Balance.objects.get(site=depot).quantity == 5
    assert Balance.objects.aggregate(q=Sum("quantity"))["q"] == 5
    assert read(browser, TRANSFER)["count"] == 1
    WarehouseAccess.objects.filter(user=owner).delete()
    assert read(browser, TRANSFER)["count"] == 0
    assert read(browser, "inventory/sites")["count"] == 1
    assert browser.get("/api/v2/inventory/balances/", {"site": str(depot.pk)}).status_code == 403
    post(browser, shop, TRANSFER, key=key, status=403, **data)
    assert browser.get(f"/api/v2/commands/{key}/").status_code == 403
    check_projection()


def order(browser, shop, article):
    supplier = Supplier.objects.create(
        party=Party.objects.create(name="Local", phone="9888888881"), code="L01"
    )
    TaxRate.objects.create(sku=article, percent=Decimal("1.234567"), starts=timezone.now())
    data = dict(
        reference="PO1",
        supplier=str(supplier.pk),
        lines=[dict(sku=str(article.pk), quantity="4", unitPaise="1099")],
    )
    result = post(browser, shop, "purchases", **data)
    return "purchases/" + result["resourceId"]


def delivery(qty, reference="D1"):
    return dict(
        reference=reference,
        lines=[dict(line=str(PurchaseOrder.objects.get().lines.get().pk), quantity=qty)],
    )


def test_order_caps_rollback_and_history(browser, manager, shop, article):
    url = order(browser, shop, article)
    supplier = Supplier.objects.get()
    for path in (f"products/{article.pk}", f"suppliers/{supplier.pk}"):
        assert (
            write(browser, path + "/archive", dict(version=1, reason="retire")).status_code == 409
        )
    post(browser, shop, url + "/approve", 1, status=403)
    post(browser, shop, url + "/receive", 1, status=409, **delivery("2"))
    post(manager, shop, url + "/approve", 1, status=200)
    data = delivery("3")
    data["lines"] *= 2
    post(browser, shop, url + "/receive", 2, status=409, **data)
    assert not Receipt.objects.exists() and not Movement.objects.exists()
    key = uuid4()
    for _ in range(2):
        post(browser, shop, url + "/receive", 2, key=key, status=200, **delivery("2"))
    post(browser, shop, url + "/receive", 3, status=409, **delivery("1"))
    assert read(browser, "purchases")["results"][0]["state"] == "partial"
    post(browser, shop, url + "/receive", 3, status=200, **delivery("2", "D2"))
    assert read(browser, "purchases/receipts")["count"] == 2
    assert Balance.objects.get().quantity == 4
    po = PurchaseOrder.objects.get()
    assert (
        po.state == "received"
        and po.lines.get().unit_paise == 1099
        and po.lines.get().gst == Decimal("1.234567")
    )
    with pytest.raises(IntegrityError), transaction.atomic():
        po.lines.update(unit_paise=1)
    check_projection()


def race(clients, call):
    barrier = Barrier(2)

    def attempt(user):
        try:
            client = Browser()
            client.cookies.update(user.cookies)
            barrier.wait(timeout=10)
            return call(client)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(attempt, u) for u in clients]
        return sorted(job.result(timeout=30) for job in futures)


@pytest.mark.django_db(transaction=True)
def test_concurrent_opening_and_last_unit(browser, manager, shop, article):
    clients = [browser, manager]
    data = opening(article, "1")
    assert race(clients, lambda c: post(c, shop, ADJUST, status=None, **data)) == [201, 409]
    data.update(kind="out", expectedVersion=2)
    assert race(clients, lambda c: post(c, shop, ADJUST, status=None, **data)) == [201, 412]
    assert Balance.objects.get().quantity == 0 and Movement.objects.count() == 2
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_concurrent_deliveries_and_redelivery(browser, manager, shop, article):
    url = order(browser, shop, article)
    post(manager, shop, url + "/approve", 1, status=200)
    data = delivery("2")
    key = uuid4()
    assert race(
        [browser, browser],
        lambda c: post(c, shop, url + "/receive", 2, status=None, key=key, **data),
    ) == [200, 200]
    assert Command.objects.filter(pk=key).count() == 1 and Receipt.objects.count() == 1
    data = delivery("2", "D2")
    assert race(
        [browser, manager], lambda c: post(c, shop, url + "/receive", 3, status=None, **data)
    ) == [200, 412]
    assert Receipt.objects.count() == 2 and Balance.objects.get().quantity == 4
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_two_operators_receiving_last_transfer_units(browser, manager, shop, depot, article):
    data = request_transfer(browser, shop, depot, article)
    obj = post(browser, shop, TRANSFER, **data)
    url = TRANSFER + "/" + obj["resourceId"]
    post(manager, shop, url + "/approve", 1, status=200)
    post(browser, shop, url + "/dispatch", 2, status=200)
    assert race(
        [browser, manager],
        lambda c: post(
            c, depot, url + "/receive", 3, status=None, quantity="5", reference=str(uuid4())
        ),
    ) == [200, 412]
    assert Transfer.objects.get().in_transit == 0
    assert Balance.objects.get(site=depot).quantity == 5
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_archive_races_opening(browser, manager, shop, article):
    def attempt(c):
        if c.cookies["sessionid"].value == browser.cookies["sessionid"].value:
            return post(c, shop, ADJUST, status=None, **opening(article))
        return write(
            c, f"products/{article.pk}/archive", dict(version=1, reason="retire")
        ).status_code

    results = race([browser, manager], attempt)
    article.refresh_from_db()
    assert results == ([201, 409] if article.active else [200, 409])
    assert Movement.objects.exists() == article.active
    check_projection()


def test_expiry_order_and_serial_receipt_splits(browser, manager, shop, article):
    article.tracking = "both"
    article.expiry_tracking = True
    article.save()
    url = order(browser, shop, article)
    post(manager, shop, url + "/approve", 1, status=200)
    data = delivery("1")

    def split(days, serial):
        return dict(
            **data["lines"][0],
            batch=str(days),
            expiry=str(timezone.localdate() + timedelta(days=days)),
            serial=serial,
        )

    later = split(10, "S1")
    sooner = split(2, "S2")
    payload = dict(reference="BOX", lines=[later, later])
    post(browser, shop, url + "/receive", 2, status=409, **payload)
    assert not Balance.objects.exists() and not Receipt.objects.exists()
    payload["lines"] = [later, sooner]
    post(browser, shop, url + "/receive", 2, status=200, **payload)
    assert [r["serial"] for r in read(browser, BALANCE, dict(eligible="true"))["results"]] == [
        "S2",
        "S1",
    ]
    assert len(read(browser, "purchases/receipts")["results"][0]["lines"]) == 2
    check_projection()


def test_role_revocation_and_operational_evidence(browser, manager, shop, article):
    from django.contrib.auth.models import Group

    from apps.accounts.models import User

    result = post(browser, shop, ADJUST, **opening(article))
    actor = User.objects.get(email="manager@example.invalid")
    actor.groups.set([Group.objects.get(name="Accountant")])
    assert read(manager, BALANCE)["count"] == 1
    post(manager, shop, ADJUST, status=403, **opening(article))
    post(
        manager,
        shop,
        f"{BALANCE}/{result['resourceId']}/disposition",
        2,
        status=403,
        quantity="1",
        target="damaged",
    )
    actor.groups.set([Group.objects.get(name="Cashier")])
    for route in (
        BALANCE,
        "inventory/movements",
        "purchases",
        "purchases/receipts",
        COUNT,
        TRANSFER,
    ):
        assert manager.get(f"/api/v2/{route}/").status_code == 403
    with pytest.raises(IntegrityError), transaction.atomic():
        Command.objects.filter(pk=result["commandId"]).update(reason="changed")
    with pytest.raises(IntegrityError), transaction.atomic():
        AuditEvent.objects.filter(command_id=result["commandId"]).update(action="replaced")
    movement = Movement.objects.get()
    with pytest.raises(IntegrityError), transaction.atomic():
        Movement.objects.create(
            command=movement.command,
            ordinal=2,
            balance=movement.balance,
            version=3,
            kind="in",
            delta=1,
            after=6,
            entered=1,
            reason="later",
            code="RICE",
            unit="kg",
            business_date=timezone.localdate(),
        )
    check_projection()


def test_cancel_approved_order_preserves_both_reasons(browser, manager, shop, article):
    url = order(browser, shop, article)
    post(manager, shop, url + "/approve", 1, status=200, reason="Terms approved")
    action = post(browser, shop, url + "/cancel", 2, status=200, reason="Supplier cancelled")
    order_record = PurchaseOrder.objects.get()
    assert order_record.state == "cancelled" and order_record.decision == "Terms approved"
    assert Command.objects.get(pk=action["commandId"]).reason == "Supplier cancelled"
    assert (
        write(
            browser, f"products/{article.pk}/archive", dict(version=1, reason="Retire")
        ).status_code
        == 200
    )
    assert not Movement.objects.exists()


def test_disposition_release_and_final_write_off(browser, manager, shop, article):
    initial = post(browser, shop, ADJUST, **opening(article, "3"))

    def move(pk, version, amount, target, status=200):
        return post(
            manager,
            shop,
            f"{BALANCE}/{pk}/disposition",
            version,
            status=status,
            quantity=amount,
            target=target,
        )

    move(initial["resourceId"], 2, "1", "written_off", 400)
    move(initial["resourceId"], 2, "3", "damaged")
    damaged = Balance.objects.get(condition="damaged")
    move(damaged.pk, 2, "1", "sellable")
    move(damaged.pk, 3, "2", "written_off")
    final = Balance.objects.get(condition="written_off")
    move(final.pk, 2, "1", "sellable", 400)
    assert read(browser, BALANCE, {"eligible": "true"})["results"][0]["quantity"] == "1.000000"
    assert final.quantity == 2 and Balance.objects.get(condition="damaged").quantity == 0
    check_projection()


def test_stale_dispatch_and_archive_pending_transfer(browser, manager, shop, depot, article):
    data = request_transfer(browser, shop, depot, article)
    result = post(browser, shop, TRANSFER, **data)
    url = TRANSFER + "/" + result["resourceId"]
    post(manager, shop, url + "/approve", 1, status=200)
    post(browser, shop, ADJUST, **{**opening(article), "kind": "out", "expectedVersion": 2})
    post(browser, shop, url + "/dispatch", 2, status=412)
    assert not Balance.objects.filter(condition="transit").exists()
    assert (
        write(
            browser, f"products/{article.pk}/archive", dict(version=1, reason="retire")
        ).status_code
        == 409
    )
    post(browser, shop, url + "/cancel", 2, status=200)
    assert (
        write(
            browser, f"products/{article.pk}/archive", dict(version=1, reason="retire")
        ).status_code
        == 200
    )
    check_projection()


def test_multiple_purchase_lines_with_exact_partial_units(browser, manager, shop, article):
    supplier = Supplier.objects.create(
        party=Party.objects.create(name="Local", phone="9888888881"), code="L01"
    )
    second = SKU.objects.create(
        product=article.product, variant="Bag", code="BAG", base_unit=Unit.objects.get(code="pcs")
    )
    data = post(
        browser,
        shop,
        "purchases",
        reference="PO-2",
        supplier=str(supplier.pk),
        lines=[
            dict(sku=str(article.pk), quantity="2.3", unitPaise="2000"),
            dict(sku=str(second.pk), quantity="1", unitPaise="798"),
        ],
    )
    url = "purchases/" + data["resourceId"]
    post(manager, shop, url + "/approve", 1, status=200)
    lines = {line.code: str(line.pk) for line in PurchaseOrder.objects.get().lines.all()}
    post(
        browser,
        shop,
        url + "/receive",
        2,
        status=200,
        reference="M1",
        lines=[dict(line=lines["RICE"], quantity="2.125"), dict(line=lines["BAG"], quantity="1")],
    )
    assert PurchaseOrder.objects.get().state == "partial"
    post(
        browser,
        shop,
        url + "/receive",
        3,
        status=200,
        reference="M2",
        lines=[dict(line=lines["RICE"], quantity="0.175")],
    )
    assert Balance.objects.get(sku=article).quantity == Decimal("2.3")
    assert PurchaseOrder.objects.get().state == "received"
    check_projection()


REPORT = "inventory/reconciliation"
RETURNS = "purchases/returns"
MATCHES = "purchases/matches"


@pytest.fixture
def second(article):
    return SKU.objects.create(
        product=article.product, code="BAGS", variant="Pack", base_unit=Unit.objects.get(code="pcs")
    )


def sheet(browser, manager, shop, depot, article, second):
    UnitConversion.objects.create(
        sku=article,
        unit=Unit.objects.get(code="g"),
        numerator=1,
        denominator=1000,
        valid_from=timezone.now(),
    )
    balances = [post(browser, shop, ADJUST, **opening(p))["resourceId"] for p in (article, second)]
    result = post(
        browser,
        shop,
        TRANSFER,
        destination=str(depot.pk),
        lines=[
            dict(source=balances[0], quantity="2500", unit="g", expectedVersion=2),
            dict(source=balances[1], quantity="3", expectedVersion=2),
        ],
    )
    url = TRANSFER + "/" + result["resourceId"]
    rows = read(browser, TRANSFER, {"search": "BAGS"})
    assert rows["count"] == 1
    lines = rows["results"][0]["lines"]
    assert len(lines) == 2 and Decimal(lines[0]["requested"]) == Decimal("2.5")
    approved = [dict(line=entry["id"], quantity="2") for entry in lines]
    post(manager, shop, url + "/approve", 1, lines=approved, status=200)
    return url, approved


def test_grouped_transfer_and_discrepancy(browser, manager, shop, depot, article, second):
    url, lines = sheet(browser, manager, shop, depot, article, second)
    post(browser, shop, url + "/dispatch", 2, status=200)
    assert Balance.objects.filter(condition="transit", quantity=2).count() == 2
    assert read(browser, REPORT, {"issues": "true"})["count"] == 0
    post(
        manager,
        depot,
        url + "/discrepancy",
        3,
        line=lines[1]["line"],
        kind="shortage",
        quantity="1",
        status=200,
    )
    assert Balance.objects.filter(condition="transit", quantity=2).count() == 2
    key = uuid4()
    for _ in range(2):
        post(
            browser,
            depot,
            url + "/receive",
            4,
            status=200,
            key=key,
            reference="DEL1",
            lines=[lines[0], {**lines[1], "quantity": "1"}],
        )
    transfer = read(browser, TRANSFER)["results"][0]
    assert (
        transfer["state"] == "dispatched"
        and transfer["lines"][1]["discrepancies"][0]["kind"] == "shortage"
    )
    assert Decimal(transfer["lines"][1]["in_transit"]) == 1
    post(
        browser,
        depot,
        url + "/receive",
        5,
        status=409,
        reference="DEL1",
        lines=[{**lines[1], "quantity": "1"}],
    )
    post(
        browser,
        depot,
        url + "/receive",
        5,
        status=200,
        reference="DEL2",
        lines=[{**lines[1], "quantity": "1"}],
    )
    assert read(browser, TRANSFER)["results"][0]["state"] == "received"
    assert read(browser, REPORT, {"issues": "true"})["count"] == 0
    check_projection()


def test_grouped_dispatch_rolls_back_on_stale_second_row(
    browser, manager, shop, depot, article, second
):
    url, _ = sheet(browser, manager, shop, depot, article, second)
    post(manager, shop, ADJUST, sku=str(second.pk), quantity="1", kind="out", expectedVersion=2)
    post(browser, shop, url + "/dispatch", 2, status=412)
    assert (
        Balance.objects.get(sku=article).quantity == 5
        and not Movement.objects.filter(kind="dispatch").exists()
    )
    assert Transfer.objects.filter(state="approved").count() == 2
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_grouped_concurrent_receiving(browser, manager, shop, depot, article, second):
    url, lines = sheet(browser, manager, shop, depot, article, second)
    post(browser, shop, url + "/dispatch", 2, status=200)
    assert race(
        [browser, manager],
        lambda c: post(
            c, depot, url + "/receive", 3, status=None, reference=str(uuid4()), lines=lines
        ),
    ) == [200, 412]
    assert Movement.objects.filter(kind="transfer_in").count() == 2
    check_projection()


def observations(browser, shop, article, second):
    entries = []
    for sku, qty in [(article, "3"), (second, "6")]:
        post(browser, shop, ADJUST, **opening(sku))
        entries.append(dict(sku=str(sku.pk), quantity=qty, expectedVersion=2, note="Aisle 4"))
    return COUNT + "/" + post(browser, shop, COUNT, lines=entries)["resourceId"] + "/reconcile"


def test_count_session_compensating_movements(browser, manager, shop, article, second):
    url = observations(browser, shop, article, second)
    post(browser, shop, url, 1, status=403)
    post(manager, shop, url, 1, status=200)
    post(manager, shop, url, 1, status=412)
    result = read(browser, COUNT)["results"][0]
    assert result["reviewedBy"] == "Reviewer"
    assert [Decimal(item["variance"]) for item in result["lines"]] == [-2, 1]
    assert Movement.objects.filter(kind="reconciliation").count() == 2
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_count_and_stock_out_race(browser, manager, shop, article, second):
    url = observations(browser, shop, article, second)

    def attempt(c):
        if c.cookies["sessionid"].value == browser.cookies["sessionid"].value:
            return post(
                c,
                shop,
                ADJUST,
                sku=str(second.pk),
                quantity="1",
                kind="out",
                expectedVersion=2,
                status=None,
            )
        return post(c, shop, url, 1, status=None)

    results = race([browser, manager], attempt)
    assert results in ([200, 412], [201, 412])
    assert Movement.objects.filter(kind="reconciliation").count() == (2 if 200 in results else 0)
    check_projection()


def test_report_detects_unbacked_transit_without_repair(browser, shop, depot, article):
    data = request_transfer(browser, shop, depot, article)
    post(browser, shop, TRANSFER, **data)
    Transfer.objects.update(state="dispatched", in_transit=5)
    before = Command.objects.count()
    rows = read(browser, REPORT, {"site": str(shop.pk), "issues": "true"})
    assert rows["count"] == 1 and rows["results"][0]["discrepancy"]
    assert Command.objects.count() == before and Balance.objects.get().quantity == 5
    assert browser.send("v2/" + REPORT).status_code == 405


def delivered(browser, manager, shop, article, second):
    supplier = Supplier.objects.create(
        party=Party.objects.create(name="Store", phone="9999999999"), code="S2"
    )
    result = post(
        browser,
        shop,
        "purchases",
        supplier=str(supplier.pk),
        reference="ORDER",
        lines=[dict(sku=str(sku.pk), quantity="1", unitPaise="1800") for sku in (article, second)],
    )
    url = "purchases/" + result["resourceId"]
    post(manager, shop, url + "/approve", 1, status=200)
    order = PurchaseOrder.objects.get()
    entries = []
    for item in order.lines.all():
        data = dict(line=str(item.pk), quantity="1")
        if item.sku.tracking == "both":
            data.update(batch="A", serial="0001")
        entries.append(data)
    post(browser, shop, url + "/receive", 2, reference="ORIGINAL", lines=entries, status=200)
    receipt = Receipt.objects.get()
    return dict(
        receipt=str(receipt.pk),
        reference="RETURN",
        lines=[dict(original=str(part.pk), quantity="1") for part in receipt.lines.all()],
    )


def test_return_limits_and_approval(browser, manager, shop, depot, article, second):
    data = delivered(browser, manager, shop, article, second)
    post(browser, depot, RETURNS, status=404, **data)
    post(
        browser,
        shop,
        RETURNS,
        status=409,
        **{**data, "lines": [{**data["lines"][0], "quantity": "2"}]},
    )
    result = post(browser, shop, RETURNS, **data)
    url = RETURNS + "/" + result["resourceId"] + "/approve"
    post(browser, shop, url, 1, status=403)
    post(manager, shop, RETURNS, status=409, **{**data, "reference": "SECOND"})
    key = uuid4()
    for _ in range(2):
        post(manager, shop, url, 1, key=key, status=200)
    post(manager, shop, url, 2, status=409)
    post(browser, shop, RETURNS, status=409, **{**data, "reference": "REPEAT"})
    assert read(browser, RETURNS)["results"][0]["lines"][0]["unitPaise"] == "1800"
    assert Movement.objects.filter(kind="purchase_return").count() == 2
    assert not Balance.objects.exclude(quantity=0).exists()
    check_projection()


def test_return_requires_exact_batch_serial_at_origin(
    browser, manager, shop, depot, article, second
):
    second.tracking = "both"
    second.save()
    data = delivered(browser, manager, shop, article, second)
    url = RETURNS + "/" + post(browser, shop, RETURNS, **data)["resourceId"] + "/approve"
    serial = Balance.objects.get(sku=second)
    transfer = post(
        browser,
        shop,
        TRANSFER,
        source=str(serial.pk),
        destination=str(depot.pk),
        expectedVersion=2,
        quantity="1",
    )
    path = TRANSFER + "/" + transfer["resourceId"]
    post(manager, shop, path + "/approve", 1, status=200)
    post(browser, shop, path + "/dispatch", 2, status=200)
    post(browser, depot, path + "/receive", 3, quantity="1", reference="IN", status=200)
    post(manager, shop, url, 1, status=409)
    assert not Movement.objects.filter(kind="purchase_return").exists()
    assert Balance.objects.get(sku=article).quantity == 1
    check_projection()


@pytest.mark.django_db(transaction=True)
def test_parallel_supplier_return_claims(browser, manager, shop, article, second):
    data = delivered(browser, manager, shop, article, second)
    assert race(
        [browser, manager],
        lambda c: post(c, shop, RETURNS, status=None, **{**data, "reference": str(uuid4())}),
    ) == [201, 409]


def test_nonposting_three_way_comparison(browser, manager, shop, article, second):
    from test_finance import write as save

    from apps.business.models import FiscalYear

    delivery = delivered(browser, manager, shop, article, second)
    draft = dict(
        context={"branch": str(shop.branch_id)},
        year=str(FiscalYear.objects.get().pk),
        date="2026-04-07",
        kind="invoice",
        supplier=str(Supplier.objects.get().pk),
        customer=None,
        reference="INV-01",
        lines=[dict(sku=str(article.pk), quantity="2", rate="10", discount="0")],
    )
    response = save(browser, "billing/drafts", draft)
    assert response.status_code == 201, response.json()
    key = response.json()["resourceId"]
    assert save(browser, "billing/drafts", {**draft, "reference": "inv-01"}).status_code == 409
    data = dict(draft=key, draftVersion=1, receipt=delivery["receipt"])
    post(browser, shop, MATCHES, status=400, draft=key, draftVersion=1)
    post(manager, shop, MATCHES, status=403, **data)
    post(browser, shop, MATCHES, **data)
    rows = read(browser, MATCHES)["results"][0]
    assert rows["state"] == "review" and any(
        "Price mismatch" in r["issues"] and "Quantity mismatch" in r["issues"]
        for r in rows["lines"]
    )
    draft["lines"] = [
        dict(sku=str(sku.pk), quantity="1", rate="1800", discount="0") for sku in (article, second)
    ]
    assert save(browser, "billing/drafts/" + key, draft, version=1, method="put").status_code == 200
    post(browser, shop, MATCHES, status=412, **data)
    post(browser, shop, MATCHES, **{**data, "draftVersion": 2})
    assert [item["state"] for item in read(browser, MATCHES)["results"]] == [
        "matched",
        "superseded",
    ]
    assert (
        not Journal.objects.exists()
        and Document.objects.get().total is None
        and Movement.objects.count() == 2
    )


def test_sale_lookup_scope_and_exact_barcode(browser, shop, article, owner, depot):
    from apps.products.models import Barcode

    Barcode.objects.create(sku=article, value="00123")
    post(browser, shop, ADJUST, **opening(article))
    assert read(browser, BALANCE, dict(barcode="123", eligible="true"))["count"] == 0
    assert read(browser, BALANCE, dict(barcode="00123", site=str(shop.pk), eligible="true"))[
        "results"
    ][0]["sku"] == str(article.pk)
    WarehouseAccess.objects.filter(user=owner).delete()
    assert (
        browser.get(
            "/api/v2/" + BALANCE + "/", {"site": str(depot.pk), "barcode": "00123"}
        ).status_code
        == 403
    )


def test_split_receipt_claims_share_one_balance(browser, manager, shop, article):
    path = order(browser, shop, article)
    post(manager, shop, path + "/approve", 1, status=200)
    split = delivery("2")["lines"][0]
    post(browser, shop, path + "/receive", 2, reference="SPLIT", lines=[split, split], status=200)
    receipt = Receipt.objects.get()
    post(browser, shop, ADJUST, sku=str(article.pk), quantity="1", kind="out", expectedVersion=3)
    lines = [dict(original=str(item.pk), quantity="2") for item in receipt.lines.all()]
    data = dict(receipt=str(receipt.pk), reference="RET", lines=lines)
    assert post(browser, shop, RETURNS, status=409, **data)["code"] == "return_stock"
    lines[1]["quantity"] = "1"
    url = RETURNS + "/" + post(browser, shop, RETURNS, **data)["resourceId"]
    post(browser, shop, url + "/cancel", 1, status=200)
    data["reference"] = "RET2"
    url = RETURNS + "/" + post(browser, shop, RETURNS, **data)["resourceId"]
    post(manager, shop, url + "/approve", 1, status=200)
    assert Balance.objects.get().quantity == 0
    assert Movement.objects.filter(kind="purchase_return").count() == 2
    check_projection()


def test_access_settings_and_return_authority(browser, manager, shop, article, second, password):
    staff = dict(
        name="Reader",
        email="reader@example.invalid",
        password=password,
        branches=[str(shop.branch_id)],
        warehouses=[],
    )
    assert "settings" in browser.get("/api/v1/auth/session/").json()["permissions"]
    assert "settings" not in manager.get("/api/v1/auth/session/").json()["permissions"]
    assert manager.get("/api/v2/users/").status_code == 403
    data = delivered(browser, manager, shop, article, second)
    assert browser.send("v2/users", {**staff, "roles": ["Employee", "Manager"]}).status_code == 400
    assert browser.send("v2/users", {**staff, "roles": ["Accountant"]}).status_code == 201
    reader = Browser()
    assert reader.auth("login", email=staff["email"], password=staff["password"]).status_code == 200
    post(reader, shop, RETURNS, status=403, **data)
    url = RETURNS + "/" + post(browser, shop, RETURNS, **data)["resourceId"]
    post(reader, shop, url + "/approve", 1, status=403)
    assert not Movement.objects.filter(kind="purchase_return").exists()


def test_receiving_remaining_lines_after_completed_sku_retires(
    browser, manager, shop, depot, article, second
):
    url, lines = sheet(browser, manager, shop, depot, article, second)
    post(browser, shop, url + "/dispatch", 2, status=200)
    post(browser, depot, url + "/receive", 3, reference="FIRST", lines=[lines[1]], status=200)
    for place, qty, version in [(shop, "3", 3), (depot, "2", 2)]:
        post(
            browser,
            place,
            ADJUST,
            kind="out",
            quantity=qty,
            sku=str(second.pk),
            expectedVersion=version,
        )
    assert (
        write(
            browser, f"products/{second.pk}/archive", dict(version=1, reason="retired")
        ).status_code
        == 200
    )
    post(browser, depot, url + "/receive", 4, reference="NEXT", lines=[lines[0]], status=200)
    assert Transfer.objects.filter(state="received").count() == 2
    check_projection()

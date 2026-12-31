from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from threading import Barrier
from time import perf_counter
from uuid import uuid4

import pytest
from conftest import Browser
from django.db import IntegrityError, connections, transaction
from django.utils import timezone
from test_catalog import read, write
from test_stock import opening, post

from apps.access.models import TerminalAccess
from apps.accounting.models import Journal
from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.billing.models import Document, DocumentLine, Snapshot
from apps.business.models import Registration, Site, Terminal, TerminalSite
from apps.commands.models import Command
from apps.inventory.models import Balance, Movement
from apps.payments.models import CashMovement, Payment, Refund
from apps.pos.models import Shift
from apps.products.models import SKU, Price, Unit, UnitConversion
from apps.sales.models import Sale, SaleReturn


def send(client, path, data, status=201, *, version=None, key=None):
    key = str(key or uuid4())
    headers = {"HTTP_X_CSRFTOKEN": client.cookies["csrftoken"].value, "HTTP_IDEMPOTENCY_KEY": key}
    if version is not None:
        headers["HTTP_IF_MATCH"] = str(version)
    r = client.post("/api/v2/" + path + "/", {"commandId": key, **data}, format="json", **headers)
    if status is None:
        return r.status_code
    assert r.status_code == status, r.json()
    return r.json()


def product(client, **kwargs):
    data = dict(
        name="Brown rice",
        sku="POS01",
        unit="kg",
        price="400",
        cost="200",
        barcodes=["001234", "ABC-01"],
        nonTaxable=True,
        weighted=True,
    )
    send(client, "products", {**data, **kwargs})
    return SKU.objects.get(code=data["sku"])


def start(client, site, terminal, actor):
    TerminalAccess.objects.create(user=actor, terminal=terminal)
    scope = dict(branch=str(site.branch_id), site=str(site.pk), terminal=str(terminal.pk))
    opened = send(client, "shifts/open", dict(opening="100", context=scope))
    return dict(context=scope, shift=opened["resourceId"])


@pytest.fixture
def register(owner, browser):
    site = Site.objects.get(warehouse=None)
    return start(browser, site, Terminal.objects.get(), owner)


def basket(register, sku, qty="1", amount="400", **kwargs):
    return dict(
        **register,
        cartId=str(uuid4()),
        lines=[
            dict(
                product=str(sku.pk),
                quantity=qty,
                productVersion=sku.version,
                expectedPrice="400",
                **kwargs,
            )
        ],
        tenders=[dict(id=str(uuid4()), method="Cash", amount=amount, tendered="1000")],
    )


@pytest.fixture
def order(register, browser):
    sku = product(browser)
    post(browser, Site.objects.get(warehouse=None), "inventory/adjustments", **opening(sku))
    return basket(register, sku)


def secondary(client, password, role="Manager"):
    email = "second@example.invalid"
    site = Site.objects.get(warehouse=None)
    send_data = dict(
        email=email,
        password=password,
        name="Reviewer",
        roles=[role],
        branches=[str(site.branch_id)],
        warehouses=[],
    )
    assert client.send("v2/users", send_data).status_code == 201
    second = Browser()
    assert second.auth("login", email=email, password=password).status_code == 200
    return second, User.objects.get(email=email)


def test_register_checkout_retry_and_evidence(browser, order):
    key = uuid4()
    result = send(browser, "pos/checkout", order, key=key)
    assert (
        result
        == send(browser, "pos/checkout", order, key=key)
        == read(browser, f"commands/{key}")["result"]
    )
    assert (
        send(browser, "pos/checkout", {**order, "customer": None}, 409, key=key)["code"]
        == "duplicate_mismatch"
    )
    send(browser, "pos/checkout", order, 409)
    sale = Sale.objects.get()
    assert (
        sale.document.number == ""
        and sale.document.state == "internal"
        and sale.document.taxable == 0
    )
    assert Payment.objects.get().allocation.amount == 400
    assert read(browser, "shifts")["results"][0]["expected"] == "500"
    assert read(browser, "payments")["results"][0]["status"] == "retained"
    assert read(browser, f"shifts/{sale.shift_id}/movements")["count"] == 2
    assert Balance.objects.get().quantity == 4
    assert not Journal.objects.exists()
    assert AuditEvent.objects.filter(command=key, action="pos.receipt").exists()
    assert (
        not write(
            browser, "products/" + str(SKU.objects.get().pk), dict(name="New rice"), version=1
        ).status_code
        >= 400
    )
    receipt = read(browser, f"sales/{sale.pk}")["snapshot"]
    assert receipt["lines"][0]["name"] == "Brown rice" and receipt["payments"][0]["change"] == "600"
    for model, values in [
        (Document, dict(reference="edit")),
        (DocumentLine, dict(gross=100)),
        (Snapshot, dict(body={})),
        (Sale, dict(status="recorded")),
        (Payment, dict(amount=2)),
        (CashMovement, dict(delta=5)),
        (Command.objects.filter(pk=key), dict(reason="edit")),
    ]:
        with pytest.raises(IntegrityError), transaction.atomic():
            getattr(model, "objects", model).update(**values)
    for balance in Balance.objects.all():
        assert balance.quantity == sum(m.delta for m in balance.movement_set.all())


def test_cash_return(browser, register, order, password):
    second, _ = secondary(browser, password)
    sale = send(browser, "pos/checkout", order)["resourceId"]
    values = dict(**register, sale=sale, reason="Incorrect item")
    request = send(browser, "returns", values)["resourceId"]
    send(browser, "returns", values, 409)
    path = f"returns/{request}/approve"
    approve = dict(**register, reason="Checked")
    send(browser, path, approve, 403, version=1)
    assert read(second, "returns")["results"][0]["condition"] == "quarantined"
    send(second, path, approve, 200, version=1)
    send(second, path, approve, 412, version=1)
    assert Refund.objects.get().amount == 400
    assert read(browser, "refunds")["count"] == 1
    assert Balance.objects.get(condition="quarantined").quantity == 1
    assert read(browser, "shifts")["results"][0]["expected"] == "100"
    for balance in Balance.objects.all():
        assert balance.quantity == sum(m.delta for m in balance.movement_set.all())


def test_shift_closing(browser, register, password):
    second, _ = secondary(browser, password)
    sid = register["shift"]
    path = f"shifts/{sid}/"
    scope = register["context"]
    send(browser, "shifts/open", dict(context=scope, opening="0"), 409)

    def move(direction, kind="cash"):
        return send(
            browser,
            path + "movements",
            dict(context=scope, amount="50", direction=direction, kind=kind, reason="Counted"),
            200,
        )

    move("in")
    move("out")
    adjustment = move("in", "adjustment")["resourceId"]
    close = dict(context=scope, counted="120", notes="short")
    send(browser, path + "close", close, 409, version=4)
    assert read(second, "shifts/adjustments")["results"][0]["delta"] == "50"
    send(
        second,
        f"shifts/adjustments/{adjustment}/approve",
        dict(**register, reason="Reviewed"),
        200,
        version=1,
    )
    send(browser, path + "close", close, 200, version=5)
    assert read(second, "shifts")["results"][0]["variance"] == "-30"
    send(browser, "shifts/open", dict(context=scope, opening="0"), 409)
    send(browser, path + "approve", dict(context=scope, reason="Checked"), 403, version=6)
    send(second, path + "approve", dict(context=scope, reason="Checked"), 200, version=6)
    assert Shift.objects.get().closed_at
    with pytest.raises(IntegrityError), transaction.atomic():
        Shift.objects.update(notes="changed")


def test_scope_scans_and_permissions(browser, register, password, settings):
    sku = product(browser)
    scope = register["context"]
    other, user = secondary(browser, password, "Cashier")
    assert read(other, "pos/terminals")["count"] == 0
    send(other, "shifts/open", dict(context=scope, opening="0"), 403)
    assert read(other, "shifts")["count"] == 0
    assert read(other, "payments")["count"] == 0
    TerminalAccess.objects.create(user=user, terminal_id=scope["terminal"])
    send(other, "shifts/open", dict(context=scope, opening="0"), 409)
    send(other, "pos/checkout", basket(register, sku), 403)
    assert (
        other.get(
            "/api/v2/pos/products/",
            dict(scope, site=str(Site.objects.exclude(warehouse=None).get().pk)),
        ).status_code
        == 403
    )
    for code in ["001234", "ABC-01"]:
        row = read(other, "pos/products", dict(scope, barcode=code))["results"][0]
        assert row["sku"] == "POS01" and "cost" not in row and row["available"] == "0"
    assert browser.get("/api/v2/pos/products/", dict(scope, barcode="1234")).status_code == 404
    settings.PRODUCTION = True
    assert browser.get("/api/v2/sales/").status_code == 403
    send(browser, "pos/checkout", basket(register, sku), 403)


def test_hold_resume_cancel(browser, order):
    data = {k: v for k, v in order.items() if k != "tenders"}
    assert browser.send("v2/pos/quote", data).json()["total"] == "400"
    held = send(browser, "pos/carts", data)["resourceId"]
    action = {k: data[k] for k in ("context", "shift")}
    assert Balance.objects.get().quantity == 5
    send(browser, "pos/checkout", order, 409)
    assert read(browser, "pos/carts")["results"][0]["lines"][0]["expectedPrice"] == "400"
    send(browser, f"pos/carts/{held}/resume", action, 200, version=1)
    Price.objects.filter(price_list__code="Retail").update(amount=401)
    send(browser, f"pos/carts/{held}/resume", action, 409, version=2)
    send(browser, "pos/checkout", dict(order, cartVersion=2), 409)
    send(browser, f"pos/carts/{held}/cancel", action, 200, version=2)
    assert read(browser, "pos/carts")["count"] == 0


def test_tampering_and_policy_blocks(browser, order):
    for value in [{"discount": "1"}, {"gross": "1"}, {"tax": 0}, {"credit": True}]:
        send(browser, "pos/checkout", {**order, **value}, 400)
    for method in ["Credit", "Bank"]:
        send(
            browser,
            "pos/checkout",
            dict(order, tenders=[dict(order["tenders"][0], method=method)]),
            400,
        )
    for delta, status in [
        ({"discount": "1"}, 400),
        ({"expectedPrice": "1"}, 409),
        ({"quantity": "0.001"}, 409),
        ({"quantity": "1.0000001"}, 400),
        ({"quantity": 1.0}, 400),
    ]:
        send(browser, "pos/checkout", dict(order, lines=[{**order["lines"][0], **delta}]), status)
    for change, code in [
        (dict(tendered="399"), 400),
        (dict(amount="401"), 409),
        (dict(amount="399"), 409),
    ]:
        send(
            browser, "pos/checkout", dict(order, tenders=[{**order["tenders"][0], **change}]), code
        )
    SKU.objects.update(non_taxable=False)
    send(browser, "pos/checkout", order, 409)
    SKU.objects.update(non_taxable=True)
    Registration.objects.create(
        installation=Site.objects.first().branch.installation,
        gstin="29AAAAA0000A1Z5",
        state="Karnataka",
    )
    send(browser, "pos/checkout", order, 409)
    assert not Sale.objects.exists() and Balance.objects.get().quantity == 5


def test_tax_and_mrp(browser, register):
    send(
        browser,
        "products",
        dict(name="Test", sku="ABC", unit="pcs", price="400", nonTaxable=True, gst="5"),
        400,
    )
    sku = product(browser, mrp="400")
    Price.objects.filter(price_list__code="MRP").update(amount=399)
    assert "MRP" in send(browser, "pos/checkout", basket(register, sku), 409)["detail"]


def test_fefo_weighted_packs(browser, register):
    sku = product(browser, tracking="batch", expiryTracking=True)
    site = Site.objects.get(warehouse=None)
    for days, condition in [(3, "sellable"), (1, "sellable"), (-1, "quarantined"), (10, "damaged")]:
        post(
            browser,
            site,
            "inventory/adjustments",
            **opening(sku, "1"),
            condition=condition,
            batch=f"B{days}",
            expiry=(timezone.localdate() + timedelta(days=days)).isoformat(),
        )
    UnitConversion.objects.create(
        sku=sku,
        unit=Unit.objects.get(code="g"),
        numerator=1,
        denominator=1000,
        valid_from=timezone.now(),
    )
    assert (
        Decimal(read(browser, "pos/products", register["context"])["results"][0]["available"]) == 2
    )
    send(browser, "pos/checkout", basket(register, sku, "1500", "600", unit="g"))
    first, last = Movement.objects.filter(kind="sale").order_by("ordinal")
    assert first.balance.lot.code == "B1" and first.delta == -1 and last.delta == Decimal("-0.5")
    send(browser, "pos/checkout", basket(register, sku, "1", "400"), 409)


def test_serial_custody(browser, register):
    sku = product(browser, tracking="serial")
    post(
        browser,
        Site.objects.get(warehouse=None),
        "inventory/adjustments",
        **opening(sku, "1"),
        serial="0001",
    )
    send(browser, "pos/checkout", basket(register, sku), 400)
    send(browser, "pos/checkout", basket(register, sku, serial="0002"), 409)
    send(browser, "pos/checkout", basket(register, sku, serial="0001"))
    send(browser, "pos/checkout", basket(register, sku, serial="0001"), 409)


def test_split_manual_and_physical_only(browser, order, register, password):
    reviewer, _ = secondary(browser, password)

    def tenders():
        return [
            dict(id=str(uuid4()), method="Cash", amount="100", tendered="150"),
            dict(id=str(uuid4()), method="Card", amount="100", reference="AUTH-123"),
            dict(id=str(uuid4()), method="UPI", amount="200", reference="REF456"),
        ]

    order["tenders"] = tenders()
    sale = send(browser, "pos/checkout", order)["resourceId"]
    assert Payment.objects.filter(status="unverified").count() == 2
    send(browser, "pos/checkout", dict(order, cartId=str(uuid4()), tenders=tenders()), 409)
    request = send(
        browser, "returns", dict(**register, sale=sale, condition="damaged", reason="Damaged")
    )["resourceId"]
    send(reviewer, f"returns/{request}/approve", dict(**register, reason="Checked"), 200, version=1)
    assert not Refund.objects.exists() and SaleReturn.objects.get().state == "unsettled"
    assert read(browser, "shifts")["results"][0]["expected"] == "200"
    assert Balance.objects.get(condition="damaged").quantity == 1
    send(
        browser,
        f"shifts/{register['shift']}/close",
        dict(context=register["context"], counted="200"),
        409,
        version=4,
    )


def test_atomic_audit_failure(browser, order, monkeypatch):
    def unavailable(*a, **kw):
        raise RuntimeError("audit unavailable")

    monkeypatch.setattr(AuditEvent.objects, "bulk_create", unavailable)
    with pytest.raises(RuntimeError, match="audit unavailable"):
        send(browser, "pos/checkout", order)
    assert (
        not Payment.objects.exists() and not Sale.objects.exists() and not Document.objects.exists()
    )
    assert not Movement.objects.filter(kind="sale").exists() and Balance.objects.get().quantity == 5
    assert Shift.objects.get().version == 1 and CashMovement.objects.count() == 1


def race(*requests):
    barrier = Barrier(2)

    def run(request):
        try:
            barrier.wait(timeout=10)
            return request()
        finally:
            connections.close_all()

    start = perf_counter()
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(run, requests))
    print("concurrent pair ms", round(1000 * (perf_counter() - start), 2), outcomes)
    return outcomes


@pytest.mark.django_db(transaction=True)
def test_concurrent_last_item(browser, register, password):
    site = Site.objects.get(warehouse=None)
    sku = product(browser)
    post(browser, site, "inventory/adjustments", **opening(sku, "1"))
    other, staff = secondary(browser, password, "Cashier")
    terminal = Terminal.objects.create(branch=site.branch, name="Next", code="OTHER")
    TerminalSite.objects.create(branch=site.branch, site=site, terminal=terminal)
    another = start(other, site, terminal, staff)
    outcome = race(
        lambda: send(browser, "pos/checkout", basket(register, sku), None),
        lambda: send(other, "pos/checkout", basket(another, sku), None),
    )
    assert (
        sorted(outcome) == [201, 409]
        and Balance.objects.get().quantity == 0
        and Payment.objects.count() == 1
    )


@pytest.mark.django_db(transaction=True)
def test_checkout_close_race(browser, order, register):
    second = Browser()
    second.cookies = browser.cookies.copy()
    result = race(
        lambda: send(browser, "pos/checkout", order, None),
        lambda: send(
            second,
            f"shifts/{register['shift']}/close",
            dict(context=register["context"], counted="100"),
            None,
            version=1,
        ),
    )
    assert result in ([201, 412], [409, 200])
    assert Sale.objects.count() == int(Shift.objects.get().state == "open")


def test_synthetic_timings(browser, register, order):
    timings = {}

    def timed(name, fn):
        start = perf_counter()
        result = fn()
        timings.setdefault(name, []).append(round((perf_counter() - start) * 1000, 2))
        return result

    sku = SKU.objects.get()
    post(
        browser,
        Site.objects.get(warehouse=None),
        "inventory/adjustments",
        sku=str(sku.pk),
        quantity="40",
        kind="in",
        expectedVersion=2,
    )
    for _ in range(3):
        for name, params in [
            ("barcode", {"barcode": "001234"}),
            ("search", {"search": "rice"}),
            ("availability", {}),
        ]:
            timed(
                name,
                lambda params=params: read(
                    browser, "pos/products", {**register["context"], **params}
                ),
            )
        assert (
            timed(
                "quote",
                lambda: browser.send(
                    "v2/pos/quote", {k: v for k, v in order.items() if k != "tenders"}
                ),
            ).status_code
            == 200
        )
    for _ in range(26):
        timed("checkout", lambda: send(browser, "pos/checkout", basket(register, sku)))
    for _ in range(3):
        assert len(timed("history", lambda: read(browser, "sales", dict(page=2)))["results"]) == 1
    print("POS timings ms", timings)


def test_expiry_rechecked_at_checkout(browser, register, monkeypatch):
    sku = product(browser, tracking="batch", expiryTracking=True)
    site = Site.objects.get(warehouse=None)
    today = timezone.localdate()
    post(
        browser,
        site,
        "inventory/adjustments",
        **opening(sku, "1"),
        batch="E1",
        expiry=today.isoformat(),
    )
    assert (
        Decimal(read(browser, "pos/products", register["context"])["results"][0]["available"]) == 1
    )
    monkeypatch.setattr(timezone, "localdate", lambda: today + timedelta(days=1))
    assert (
        Decimal(read(browser, "pos/products", register["context"])["results"][0]["available"]) == 0
    )
    assert send(browser, "pos/checkout", basket(register, sku), 409)["code"] == "insufficient_stock"
    assert Balance.objects.get().quantity == 1


def test_manual_reference_and_drawer_limits(browser, order, register):
    tender = dict(id=str(uuid4()), method="UPI", amount="400", reference="manual-123")
    for invalid in [
        dict(tender, reference=""),
        dict(tender, reference="1" * 16),
        dict(tender, tendered="400"),
    ]:
        send(browser, "pos/checkout", dict(order, tenders=[invalid]), 400)
    send(browser, "pos/checkout", dict(order, tenders=[tender]))
    duplicate = dict(tender, method="Card", id=str(uuid4()), reference="MANUAL-123")
    assert (
        send(browser, "pos/checkout", dict(order, cartId=str(uuid4()), tenders=[duplicate]), 409)[
            "code"
        ]
        == "duplicate_reference"
    )
    assert read(browser, "payments")["results"][0]["status"] == "unverified"
    assert read(browser, "shifts")["results"][0]["expected"] == "100"
    assert CashMovement.objects.count() == 1
    assert not AuditEvent.objects.filter(action__icontains="manual-123").exists()
    path = f"shifts/{register['shift']}/movements"
    move = dict(context=register["context"], kind="cash", direction="out", amount="101")
    send(browser, path, move, 400)
    send(browser, path, dict(move, reason="Petty cash"), 409)
    assert CashMovement.objects.count() == 1


def test_cashier_cannot_set_eligibility_or_read_other_drawer(browser, order, password, register):
    other, user = secondary(browser, password, "Cashier")
    TerminalAccess.objects.create(user=user, terminal=Terminal.objects.get())
    pk = order["lines"][0]["product"]
    assert write(other, "products/" + pk, dict(nonTaxable=True), version=1).status_code == 403
    receipt = send(browser, "pos/checkout", order)
    assert other.get("/api/v2/sales/" + receipt["resourceId"] + "/").status_code == 404
    assert other.get("/api/v2/shifts/" + register["shift"] + "/movements/").status_code == 404
    assert read(other, "payments")["count"] == 0
    assert other.get("/api/v2/accounting/audit/").status_code == 403
    assert any(
        entry["action"] == "pos.checkout" for entry in read(browser, "accounting/audit")["results"]
    )


def test_unfunded_refund_rolls_back_stock(browser, order, register, password):
    reviewer, _ = secondary(browser, password)
    receipt = send(browser, "pos/checkout", order)
    send(
        browser,
        f"shifts/{register['shift']}/movements",
        dict(
            context=register["context"], kind="cash", direction="out", amount="500", reason="Drop"
        ),
        200,
    )
    request = send(
        browser, "returns", dict(**register, sale=receipt["resourceId"], reason="Unopened")
    )["resourceId"]
    send(
        reviewer, f"returns/{request}/approve", dict(**register, reason="Reviewed"), 409, version=1
    )
    assert SaleReturn.objects.get().state == "pending" and not Refund.objects.exists()
    assert Balance.objects.get().quantity == 4
    send(
        reviewer,
        f"returns/{request}/decline",
        dict(**register, reason="No drawer funds"),
        200,
        version=1,
    )
    assert SaleReturn.objects.get().state == "declined"


def test_missing_payment_cannot_seal_sale(browser, order, monkeypatch):
    monkeypatch.setattr("apps.sales.services.settle", lambda *args: [])
    with pytest.raises(IntegrityError, match="Incomplete register sale"), transaction.atomic():
        send(browser, "pos/checkout", order)
    assert not Sale.objects.exists() and not Payment.objects.exists()
    assert Balance.objects.get().quantity == 5 and not Snapshot.objects.exists()

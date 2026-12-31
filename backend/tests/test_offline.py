import json
from datetime import timedelta
from time import perf_counter
from uuid import uuid4

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from test_catalog import read
from test_pos import order as order
from test_pos import race, secondary, send, start
from test_pos import register as register

from apps.access.models import TerminalAccess
from apps.audit.models import AuditEvent
from apps.billing.models import Snapshot
from apps.business.models import Site, Terminal, TerminalSite
from apps.inventory.models import Balance, Movement
from apps.payments.models import CashMovement, Payment
from apps.pos import offline
from apps.pos.models import OfflineGrant, Shift, Submission
from apps.products.models import SKU, Price
from apps.sales.models import Sale

pytestmark = pytest.mark.usefixtures("order")


def issue(register, qty="4"):
    b = Balance.objects.get()
    return dict(
        **register,
        reason="Network outage drill",
        allocations=[dict(balance=str(b.pk), quantity=qty, version=b.version)],
    )


@pytest.fixture
def reviewer(browser, password):
    return secondary(browser, password)[0]


@pytest.fixture
def paired(register, browser, reviewer):
    response = send(reviewer, "offline/issue", issue(register), 200)
    grant = OfflineGrant.objects.get()
    assert response["pairing"] == offline.pairing(grant)
    device = uuid4()
    send(
        browser,
        "offline/enroll",
        dict(
            **register,
            grant=str(grant.pk),
            device=str(device),
            proof=offline.mac(grant, "pair:" + str(grant.pk), device=device),
        ),
        200,
    )
    grant.refresh_from_db()
    return grant


def payload(grant, sequence=1):
    sale = offline.catalog_page(grant, None)
    row = sale["items"][0]
    line = {
        k: row[k]
        for k in (
            "allowance",
            "digest",
            "product",
            "name",
            "sku",
            "variant",
            "price",
            "version",
            "unit",
            "batch",
            "serial",
            "expiry",
        )
    }
    return dict(
        **{k: sale[k] for k in ("installation", "operator", "grant", "device", "context", "shift")},
        commandId=str(uuid4()),
        payloadVersion=1,
        sequence=sequence,
        created=timezone.now().isoformat(),
        lines=[dict(**line, quantity="1")],
        tender=dict(id=str(uuid4()), method="Cash", amount="400", tendered="500"),
        change="100",
    )


def submit(browser, grant, body, status=200):
    proof = offline.mac(grant, "sale:" + offline.canonical(body))
    return send(browser, "sync", dict(**body, proof=proof), status, key=body["commandId"])


def decision(grant, client, register, action, status=200):
    grant.refresh_from_db()
    return send(
        client,
        "offline/review",
        dict(
            **register,
            grant=str(grant.pk),
            version=grant.version,
            action=action,
            reason="Compared stock with paper log",
        ),
        status,
    )


def test_pairing_scope_and_stock(browser, reviewer, register, order):
    send(browser, "offline/issue", issue(register), 403)
    send(reviewer, "offline/issue", issue(register), 200)
    grant = OfflineGrant.objects.get()
    send(reviewer, "offline/issue", issue(register), 409)
    send(
        browser,
        "offline/enroll",
        dict(**register, grant=str(grant.pk), device=str(uuid4()), proof="0" * 64),
        403,
    )
    assert (
        read(browser, "pos/products", register["context"])["results"][0]["available"] == "1.000000"
    )
    send(browser, "pos/checkout", {**order, "lines": [dict(order["lines"][0], quantity="2")]}, 409)
    send(
        browser,
        "shifts/" + register["shift"] + "/close",
        dict(context=register["context"], counted="100"),
        409,
        version=2,
    )
    decision(grant, reviewer, register, "release", 409)
    assert not Sale.objects.exists()


def test_catalog_and_reconciliation(browser, reviewer, paired, register):
    cursor = ""
    for phase in ("initial", "delta"):
        start_time = perf_counter()
        response = browser.get(
            "/api/v2/offline/catalog/",
            dict(shift=register["shift"], cursor=cursor),
            HTTP_X_DEVICE_PROOF=offline.mac(paired, "catalog:" + str(paired.pk)),
        )
        print(phase, round((perf_counter() - start_time) * 1000, 2), "ms")
        assert response.status_code == 200
        evidence = response.json()["evidence"]
        assert "cost" not in evidence and response.json()["signature"] == offline.mac(
            paired, evidence, purpose="verify"
        )
        feed = json.loads(evidence)
        assert len(feed["items"]) == int(not cursor)
        cursor = feed["cursor"]
    data = payload(paired)
    key = data["commandId"]
    started = perf_counter()
    result = submit(browser, paired, data)
    print("submit ms", round((perf_counter() - started) * 1000, 2))
    assert result == submit(browser, paired, data) == read(browser, "sync/" + key)
    assert result["fingerprint"] == offline.digest(data)
    submit(browser, paired, {**data, "change": "90"}, 409)
    assert AuditEvent.objects.filter(action="offline.duplicate").exists()
    assert Payment.objects.count() == Snapshot.objects.count() == Sale.objects.count() == 1
    assert Balance.objects.get().quantity == 4 and paired.allowances.get().consumed == 1
    assert CashMovement.objects.get(kind="sale").delta == 400
    with pytest.raises(IntegrityError), transaction.atomic():
        Submission.objects.update(payload={})
    send(browser, "pos/resolve", dict(**register, cartId=key, checkoutId=key, outcome="saved"), 200)
    manifest = dict(fingerprints=[result["fingerprint"]], total="400")
    proof = offline.mac(paired, "seal:" + str(paired.pk) + ":" + offline.canonical(manifest))
    send(
        browser,
        "offline/seal",
        dict(**register, **manifest, grant=str(paired.pk), proof=proof),
        200,
    )
    decision(paired, browser, register, "release", 403)
    decision(paired, reviewer, register, "release")
    assert (
        read(browser, "pos/products", register["context"])["results"][0]["available"] == "4.000000"
    )
    send(
        browser,
        "shifts/" + register["shift"] + "/close",
        dict(context=register["context"], counted="500"),
        200,
        version=Shift.objects.get().version,
    )
    assert submit(browser, paired, data) == result


@pytest.mark.parametrize(
    "case",
    [
        "price",
        "batch",
        "serial",
        "version",
        "exhausted",
        "sequence",
        "clock",
        "cash",
        "revoked",
        "amount",
        "expired",
        "limit",
    ],
)
def test_conflict_preserves_evidence(case, browser, paired, reviewer, register, monkeypatch):
    data = payload(paired)
    if case == "price":
        Price.objects.filter(price_list__code="Retail").update(amount=401)
        assert offline.catalog_page(paired, None)["removed"] == [data["lines"][0]["allowance"]]
    elif case == "version":
        SKU.objects.update(version=2)
    elif case in ("batch", "serial"):
        data["lines"][0][case] = "forged"
    elif case == "exhausted":
        data["lines"][0]["quantity"] = "5"
    elif case == "sequence":
        data["sequence"] = 2
    elif case == "clock":
        data["created"] = (timezone.now() + timedelta(hours=1)).isoformat()
    elif case == "cash":
        data["change"] = "0"
    elif case == "revoked":
        decision(paired, reviewer, register, "revoke")
    elif case == "amount":
        data["tender"].update(amount="300", tendered="400")
    elif case == "expired":
        monkeypatch.setattr(timezone, "now", lambda: paired.expires)
    elif case == "limit":
        data["tender"].update(amount="2500001", tendered="2500101")
    result = submit(browser, paired, data, 409)
    assert result == submit(browser, paired, data, 409)
    assert not Sale.objects.exists() and not Movement.objects.filter(kind="sale").exists()
    assert not Payment.objects.exists() and not paired.allowances.get().consumed
    started = perf_counter()
    assert (
        read(reviewer, "offline/status", dict(shift=register["shift"]))["submissions"][0]["state"]
        == "conflict"
    )
    print("conflict lookup ms", round((perf_counter() - started) * 1000, 2))
    decision(paired, reviewer, register, "investigate")
    decision(paired, reviewer, register, "release", 409)


def test_wrong_identity_and_permission(browser, paired, reviewer):
    data = payload(paired)
    submit(browser, paired, {**data, "installation": str(uuid4())}, 403)
    submit(browser, paired, {**data, "operator": str(uuid4())}, 403)
    submit(reviewer, paired, data, 404)
    submit(browser, paired, {**data, "payloadVersion": 2}, 400)
    submit(
        browser,
        paired,
        {**data, "tender": dict(id=str(uuid4()), method="Card", amount="400", reference="ABCD12")},
        400,
    )
    TerminalAccess.objects.all().delete()
    submit(browser, paired, data, 403)
    assert not Submission.objects.exists()


@pytest.mark.django_db(transaction=True)
def test_racing_offline_submissions(browser, paired):
    data = payload(paired)
    assert race(*[lambda: submit(browser, paired, data, None) for _ in range(2)]) == [200, 200]
    assert (
        Sale.objects.count()
        == Payment.objects.count()
        == Submission.objects.count()
        == Snapshot.objects.count()
        == 1
    )
    assert paired.allowances.get().consumed == 1 and Balance.objects.get().quantity == 4


@pytest.mark.django_db(transaction=True)
def test_racing_terminal_grants(browser, register, password):
    site = Site.objects.get(warehouse=None)
    other, user = secondary(browser, password)
    terminal = Terminal.objects.create(branch=site.branch, name="Till 2", code="EXT")
    TerminalSite.objects.create(branch=site.branch, site=site, terminal=terminal)
    second = start(other, site, terminal, user)
    outcomes = race(
        lambda: send(browser, "offline/issue", issue(second), None),
        lambda: send(other, "offline/issue", issue(register), None),
    )
    assert sorted(outcomes) == [200, 409] and OfflineGrant.objects.count() == 1


def test_two_offline_browsers(live_server, browser, register, reviewer, password, tmp_path):
    import os
    import subprocess
    from pathlib import Path

    from apps.accounts.models import User

    site = Site.objects.get(warehouse=None)
    terminal = Terminal.objects.create(branch=site.branch, name="Second till", code="OFF")
    TerminalSite.objects.create(branch=site.branch, site=site, terminal=terminal)
    second = start(reviewer, site, terminal, User.objects.get(email="second@example.invalid"))
    code = send(browser, "offline/issue", issue(second, "1"), 200)["pairing"]
    subprocess.run(
        ["node", "scripts/check-offline.mjs", live_server.url, str(tmp_path)],
        cwd=Path(__file__).resolve().parents[2] / "frontend",
        env={
            k: os.environ[k]
            for k in ("PATH", "HOME", "TMPDIR", "PW_CHANNEL", "USER", "LANG")
            if k in os.environ
        },
        text=True,
        input=json.dumps(dict(password=password, code=code)),
        check=True,
        timeout=180,
    )
    assert Submission.objects.filter(accepted=True).count() == 2
    assert Sale.objects.count() == Payment.objects.count() == Snapshot.objects.count() == 2
    assert Balance.objects.get().quantity == 3
    assert CashMovement.objects.filter(kind="sale", delta=400).count() == 2
    assert OfflineGrant.objects.filter(released_at__isnull=False).count() == 1
    assert AuditEvent.objects.filter(action="offline.recovery.authorized").exists()


def test_register_poll_does_not_extend_idle_session(browser, paired, register):
    session = browser.session
    session["seen"] -= 15
    session.save()
    for route in ("status", "catalog"):
        response = browser.get(
            f"/api/v2/offline/{route}/",
            dict(shift=register["shift"]),
            HTTP_X_DEVICE_PROOF=offline.mac(paired, "catalog:" + str(paired.pk)),
        )
        assert response.status_code == 200
        assert browser.session["seen"] == session["seen"]


def test_quarantine_and_adjustment_respect_revoked_allocation(browser, reviewer, paired, register):
    from test_stock import ADJUST, BALANCE, post

    decision(paired, reviewer, register, "revoke")
    b = Balance.objects.get()
    post(
        browser,
        b.site,
        ADJUST,
        status=409,
        sku=str(b.sku_id),
        quantity="2",
        kind="out",
        expectedVersion=b.version,
    )
    post(
        browser,
        b.site,
        f"{BALANCE}/{b.pk}/disposition",
        b.version,
        status=409,
        quantity="2",
        target="damaged",
    )
    assert Balance.objects.get().quantity == 5
    assert not paired.allowances.get().consumed


def test_cumulative_exposure_and_replayed_tender(browser, monkeypatch, request, register):
    monkeypatch.setattr(offline, "MAX_PAISE", 400)
    grant = request.getfixturevalue("paired")
    original = payload(grant)
    key = original["commandId"]
    result = submit(browser, grant, original)
    send(browser, "pos/resolve", dict(**register, cartId=key, checkoutId=key, outcome="saved"), 200)
    assert submit(browser, grant, original) == result
    assert submit(browser, grant, payload(grant, 2), 409)["code"] == "exposure"
    assert Sale.objects.count() == 1 and grant.allowances.get().consumed == 1

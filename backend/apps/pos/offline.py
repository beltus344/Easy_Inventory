"""Shift-scoped grants and physical reservations for the local cash pilot."""

import hashlib
import hmac
import json
from datetime import timedelta

from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import PermissionDenied

from apps.business.models import Registration
from apps.commands.services import Conflict, authorize, check_version
from apps.inventory.models import Balance, StockCount, Transfer
from apps.inventory.services import available, eligible_stock, lock_articles
from apps.sales.services import catalog, checkout, pricing

from .models import Allowance, OfflineGrant
from .services import advance

CASHIER = {"pos_use", "pos_checkout", "terminal_context"}
REVIEW = {"pos_review", "terminal_context", "stock_read"}
MAX_COUNT = 100
MAX_PAISE = 2500000
DURATION = timedelta(hours=8)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def pairing(grant):
    return salted_hmac("pos.pair.v1", str(grant.pk), algorithm="sha256").hexdigest()[:32]


def verification_key(grant):
    # Only the paired operator receives this per-grant key, imported for verification only.
    return salted_hmac("pos.feed.v1", f"{grant.pk}:{grant.device}", algorithm="sha256").digest()


def mac(grant, message, *, device=None, purpose="sign"):
    key = (
        verification_key(grant)
        if purpose == "verify"
        else hashlib.sha256(f"sign:{pairing(grant)}:{device or grant.device}".encode()).digest()
    )
    return hmac.new(key, message.encode(), "sha256").hexdigest()


def verify(grant, message, proof, device=None):
    if not hmac.compare_digest(mac(grant, message, device=device), proof):
        raise PermissionDenied("Invalid enrollment proof.")


def state(grant):
    if grant.released_at:
        return "released"
    if grant.manifest is not None:
        return "sealed"
    if grant.revoked_at or grant.epoch != grant.shift.operator.auth_epoch:
        return "revoked"
    now = timezone.now()
    if now >= grant.expires or (
        not grant.device and now >= grant.created_at + timedelta(minutes=10)
    ):
        return "expired"
    return "active" if grant.device else "pairing"


def policy(shift):
    if Registration.objects.exists() or shift.branch.installation.currency != "INR":
        raise Conflict("ineligible", "Offline sales require an unregistered INR business.")


def snapshot(balance, sku):
    price, blocked = pricing(sku)
    if blocked or balance.expired:
        raise Conflict("ineligible", blocked or "Unavailable product or expired lot.")
    mrp = next(
        (
            str(p.amount)
            for p in sku.current_prices
            if p.price_list.code == "MRP" and p.price_list.active and p.starts <= timezone.now()
        ),
        None,
    )
    return dict(
        product=str(sku.pk),
        name=sku.product.name,
        sku=sku.code,
        variant=sku.variant,
        version=sku.version,
        unit=sku.base_unit.code,
        scale=sku.base_unit.scale,
        price=str(price),
        mrp=mrp,
        nonTaxable=True,
        active=True,
        barcodes=sorted(b.value for b in sku.scans),
        conversions=sorted(
            [[c.unit.code, str(c.numerator), str(c.denominator)] for c in sku.active_conversions]
        ),
        batch=balance.lot.code if balance.lot else None,
        serial=balance.serial.code if balance.serial else None,
        expiry=balance.lot.expiry.isoformat() if balance.lot and balance.lot.expiry else None,
    )


def issue(shift, key, rows, scope):
    authorize(shift.operator, CASHIER, scope)
    policy(shift)
    if (
        OfflineGrant.objects.filter(shift=shift).exists()
        or shift.attempts.filter(resolution=None).exists()
    ):
        raise Conflict("occupied", "One grant per shift. Resolve pending checkouts first.")
    requested = {r["balance"]: r for r in rows}
    stock = Balance.objects.filter(site=shift.site, pk__in=requested)
    ids = stock.values_list("sku_id", flat=True)
    lock_articles(ids)
    products = {s.pk: s for s in catalog().filter(pk__in=ids)}
    locked = list(
        eligible_stock(stock)
        .select_related("serial", "lot", "sku__base_unit")
        .order_by("pk")
        .select_for_update(of=("self",))
    )
    if (
        len(locked) != len(rows)
        or len(requested) != len(rows)
        or StockCount.objects.filter(balance__in=requested, state="pending").exists()
        or Transfer.objects.filter(source__in=requested, state__in=["pending", "approved"]).exists()
    ):
        raise Conflict(
            "unavailable",
            "Choose distinct eligible balances without outstanding transfers or counts.",
        )
    grant = OfflineGrant.objects.create(
        issued_id=key,
        shift=shift,
        epoch=shift.operator.auth_epoch,
        expires=timezone.now() + DURATION,
        limit_count=MAX_COUNT,
        limit_paise=MAX_PAISE,
    )
    events = [("offline.issued", grant)]
    for b in locked:
        qty = requested[b.pk]["quantity"]
        check_version(b, requested[b.pk]["version"])
        available(b, qty)
        if b.sku_id not in products:
            raise Conflict("inactive", "This unit is unavailable.")
        row = Allowance.objects.create(
            grant=grant, balance=b, allocated=qty, snapshot=snapshot(b, products[b.sku_id])
        )
        events.append(("offline.allocated", row))
    advance(shift)
    return grant, events


def enroll(grant, data):
    if state(grant) != "pairing":
        raise Conflict(
            "pairing_closed", "Pairing has expired or the shift has already been enrolled."
        )
    verify(grant, "pair:" + str(grant.pk), data["proof"], device=data["device"])
    grant.device = data["device"]
    grant.enrolled_at = timezone.now()
    advance(grant)
    return grant, [("offline.enrolled", grant)]


def catalog_page(grant, cursor):
    # The allocation set is frozen. Changes invalidate affected rows until reconciliation.
    rows = list(grant.allowances.select_related("balance__lot", "balance__serial").order_by("pk"))
    products = {p.pk: p for p in catalog().filter(pk__in={r.balance.sku_id for r in rows})}
    removed = []
    for r in rows:
        sku = products.get(r.balance.sku_id)
        try:
            valid = sku and snapshot(r.balance, sku) == r.snapshot
        except Conflict:
            valid = False
        if not valid:
            removed.append(str(r.pk))
    shift = grant.shift
    items = [
        dict(
            **r.snapshot,
            allowance=str(r.pk),
            allocated=str(r.allocated),
            balance=str(r.balance_id),
            digest=digest(r.snapshot),
        )
        for r in rows
    ]
    version = digest(items)
    return dict(
        grant=str(grant.pk),
        device=str(grant.device),
        installation=str(shift.branch.installation_id),
        operator=str(shift.operator_id),
        shift=str(shift.pk),
        context=dict(
            branch=str(shift.branch_id), site=str(shift.site_id), terminal=str(shift.terminal_id)
        ),
        issued=grant.created_at.isoformat(),
        expires=grant.expires.isoformat(),
        limitCount=grant.limit_count,
        limitPaise=grant.limit_paise,
        action="cash",
        version=1,
        cursor=version,
        removed=removed,
        serverTime=timezone.now().isoformat(),
        items=[] if version == cursor else items,
        enrolled=grant.enrolled_at.isoformat(),
        accepted=[
            s.fingerprint for s in grant.submissions.filter(accepted=True).order_by("sequence")
        ],
    )


def post(shift, grant, data, raw):
    if state(grant) != "active":
        raise Conflict(
            "grant_" + state(grant),
            "Authorization unavailable. Preserve the cash and goods evidence.",
        )
    if data["created"] < grant.enrolled_at or data["created"] >= min(
        grant.expires, timezone.now() + timedelta(seconds=30)
    ):
        raise Conflict("clock", "Review local time and authorization.")
    prior = grant.submissions.all()
    if (
        prior.filter(accepted=False).exists()
        or data["sequence"] != prior.count() + 1
        or data["sequence"] > grant.limit_count
    ):
        raise Conflict("sequence", "Review prior submissions and the transaction limit.")
    tender = data["tender"]
    if (
        sum(map(int, prior.values_list("payload__tender__amount", flat=True))) + tender["amount"]
        > grant.limit_paise
        or tender["tendered"] - tender["amount"] != data["change"]
    ):
        raise Conflict("exposure", "Check cash change and the cumulative grant limit.")
    rows = {
        r.pk: r
        for r in grant.allowances.select_related(
            "balance__serial", "balance__lot", "balance__sku__base_unit"
        ).filter(pk__in=[line["allowance"] for line in data["lines"]])
    }
    if len(rows) != len(data["lines"]):
        raise Conflict("allocation", "Missing or repeated stock allowance.")
    ids = {r.balance.sku_id for r in rows.values()}
    lock_articles(ids)
    products = {p.pk: p for p in catalog().filter(pk__in=ids)}
    lines = []
    reserved = {}
    for line, original in zip(data["lines"], raw["lines"], strict=True):
        row = rows[line["allowance"]]
        b = row.balance
        sku = products.get(b.sku_id)
        facts = row.snapshot
        if not sku or snapshot(b, sku) != facts:
            raise Conflict(
                "catalog_changed", "Review the original product, price and tracking evidence."
            )
        if line["digest"] != digest(facts) or any(
            original[k] != facts[k]
            for k in (
                "product",
                "sku",
                "name",
                "variant",
                "price",
                "version",
                "unit",
                "batch",
                "serial",
                "expiry",
            )
        ):
            raise Conflict("snapshot", "The sale differs from its authorized item.")
        qty = line["quantity"]
        if row.consumed + qty > row.allocated:
            raise Conflict("exhausted", "Insufficient remaining allowance.")
        row.consumed += qty
        advance(row)
        reserved[b.pk] = qty
        lines.append(
            dict(
                product=b.sku_id,
                productVersion=sku.version,
                expectedPrice=line["price"],
                quantity=qty,
                balance=b.pk,
                serial=facts["serial"],
            )
        )
    sale, events = checkout(
        shift,
        data["commandId"],
        dict(cartId=data["commandId"], lines=lines, tenders=[tender]),
        reserved=reserved,
    )
    grant.last_sync = timezone.now()
    advance(grant)
    return sale, [*events, ("offline.synchronized", grant)]


def seal(grant, data):
    if grant.manifest is not None or grant.released_at:
        raise Conflict("sealed", "This manifest has already been submitted.")
    manifest = dict(fingerprints=data["fingerprints"], total=str(data["total"]))
    if grant.device:
        verify(grant, "seal:" + str(grant.pk) + ":" + canonical(manifest), data.get("proof", ""))
    elif not grant.revoked_at:
        raise Conflict("pairing", "Revoke an unused pairing before confirming zero sales.")
    rows = list(grant.submissions.select_related("command").order_by("sequence"))
    if (
        any(not r.accepted for r in rows)
        or manifest["fingerprints"] != [r.fingerprint for r in rows]
        or data["total"] != sum(int(r.payload["tender"]["amount"]) for r in rows)
        or grant.shift.attempts.filter(resolution=None).exists()
    ):
        raise Conflict(
            "unresolved", "Confirm all checkouts and investigate discrepancies before sealing."
        )
    grant.manifest = manifest
    advance(grant)
    return grant, [("offline.sealed", grant)]


def recovery(grant, data):
    if not grant.device or grant.released_at:
        raise Conflict("unavailable", "This browser enrollment cannot restore a journal.")
    verify(grant, "recover:" + str(grant.pk) + ":" + canonical(data["fingerprints"]), data["proof"])
    posted = list(
        grant.submissions.filter(accepted=True)
        .order_by("sequence")
        .values_list("fingerprint", flat=True)
    )
    if posted != data["fingerprints"][: len(posted)]:
        raise Conflict("mismatch", "The file does not match the accepted transactions.")
    return grant, [("offline.recovery.authorized", grant)]


def review(grant, data):
    check_version(grant, data["version"])
    if grant.released_at:
        raise Conflict("released", "This grant is closed.")
    action = data["action"]
    if action == "release":
        if grant.manifest is None or grant.submissions.filter(accepted=False).exists():
            raise Conflict(
                "unresolved", "Review the operator's sealed manifest before releasing stock."
            )
        lock_articles(grant.allowances.values_list("balance__sku_id", flat=True))
        grant.released_at = timezone.now()
    elif action == "revoke":
        if grant.revoked_at:
            raise Conflict("revoked", "This grant was already revoked.")
        grant.revoked_at = timezone.now()
    advance(grant)
    return grant, [("offline." + action, grant)]

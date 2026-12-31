from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.commands.models import Command
from apps.commands.services import Conflict, check_version, command_fingerprint
from apps.inventory.services import require_state
from apps.payments.services import cash, expected_cash, require_refund_clearance

from .models import Adjustment, Cart, CheckoutAttempt, OfflineGrant, Shift


def open_shift(actor, scope, key, data):
    shift = Shift.objects.create(
        operator=actor, opening=int(data["opening"]), opened_id=key, **locations(scope)
    )
    events = [("pos.opened", shift)]
    cash(shift, key, "opening", shift.opening, events)
    return shift, events


def locations(scope):
    return {key + "_id": scope[key] for key in ("branch", "site", "terminal")}


def locked_shift(actor, scope, pk, *, review=False, pending=False):
    shift = get_object_or_404(
        Shift.objects.select_for_update(of=("self",)).select_related(
            "branch__installation", "site", "terminal", "operator"
        ),
        pk=pk,
        **locations(scope),
    )
    if review == (shift.operator_id == actor.pk):
        raise PermissionDenied(
            "A different authorized user must review this drawer."
            if review
            else "Operate only your own shift."
        )
    require_state(shift, "pending" if pending else "open")
    return shift


def advance(row):
    row.version += 1
    row.save()


def close_shift(shift, key, data, version):
    check_version(shift, version)
    if OfflineGrant.objects.filter(shift=shift, released_at=None).exists():
        raise Conflict(
            "offline_open", "Seal the offline manifest and obtain independent reconciliation first."
        )
    if shift.attempts.filter(resolution=None).exists():
        raise Conflict("unresolved", "Confirm the previous checkout before closing.")
    if shift.cart_set.filter(state__in=["held", "resumed"]).exists():
        raise Conflict("unresolved", "Resume or cancel all held carts before closing.")
    if shift.adjustment_set.filter(state="pending").exists():
        raise Conflict(
            "unresolved", "A different reviewer must decide the pending cash adjustment."
        )
    require_refund_clearance(shift)
    shift.expected = expected_cash(shift)
    shift.counted = int(data["counted"])
    shift.notes = data.get("notes", "")
    shift.closing_id = key
    if shift.expected == shift.counted:
        shift.state = "closed"
        shift.closed_at = timezone.now()
    else:
        shift.state = "pending"
    advance(shift)
    return shift, [("pos.close." + shift.state, shift)]


def approve_shift(shift, key, version):
    check_version(shift, version)
    shift.closed_at = timezone.now()
    shift.state = "closed"
    shift.reviewed_id = key
    advance(shift)
    return shift, [("pos.close.approved", shift)]


def movement(shift, key, data):
    delta = int(data["amount"]) * (1 if data["direction"] == "in" else -1)
    if data["kind"] == "adjustment":
        item = Adjustment.objects.create(shift=shift, submitted_id=key, delta=delta)
        advance(shift)
        return item, [("pos.adjustment.request", item)]
    events = []
    cash(shift, key, "deposit" if delta > 0 else "withdrawal", delta, events)
    advance(shift)
    return shift, events


def review_adjustment(shift, key, pk, version, approve):
    item = get_object_or_404(Adjustment.objects.select_for_update(), pk=pk, shift=shift)
    check_version(item, version)
    require_state(item, "pending")
    item.state = "approved" if approve else "declined"
    item.decision_id = key
    events = [("pos.adjustment." + item.state, item)]
    if approve:
        cash(shift, key, "adjustment", item.delta, events)
    advance(item)
    advance(shift)
    return item, events


def prepare_checkout(shift, key, data):
    if shift.attempts.filter(resolution=None).exists():
        raise Conflict(
            "resolve_checkout", "Check the outstanding checkout before starting another."
        )
    if Cart.objects.filter(pk=data["cartId"], state="converted").exists():
        raise Conflict("cart_changed", "This cart has already been processed.")
    attempt = CheckoutAttempt.objects.create(shift=shift, prepared_id=key, cart_id=data["cartId"])
    advance(shift)
    return attempt, [("pos.checkout.prepared", attempt)]


def check_attempt(shift, key, data):
    attempt = CheckoutAttempt.objects.select_for_update().filter(pk=key).first()
    if attempt:
        if attempt.shift_id != shift.pk:
            # A foreign shift must never consume the original operator's key.
            raise PermissionDenied()
        if (
            attempt.resolution_id
            or not attempt.prepared_id
            or attempt.cart_id != data["cartId"]
            or attempt.prepared.payload_hash
            != command_fingerprint(
                "pos.prepare",
                None,
                None,
                dict(branch=shift.branch_id, site=shift.site_id, terminal=shift.terminal_id),
                data,
            )
        ):
            raise Conflict(
                "attempt_mismatch", "Checkout was resolved or its original input changed."
            )
    elif (
        "payloadVersion" in data
        or shift.attempts.filter(resolution=None, prepared__isnull=False).exists()
    ):
        raise Conflict("resolve_checkout", "Use the matching prepared checkout command.")
    else:
        # Older clients send checkout directly. A saved sale still needs acknowledgment.
        CheckoutAttempt.objects.create(pk=key, shift=shift, cart_id=data["cartId"])


def resolve_checkout(shift, key, data):
    attempt = get_object_or_404(
        shift.attempts.select_for_update(), pk=data["checkoutId"], cart_id=data["cartId"]
    )
    if attempt.resolution_id:
        raise Conflict("resolved", "The checkout was already reviewed. Refresh the register.")
    # execute() serializes this operator. An absent result can only be fenced while
    # holding the same operator and shift locks that checkout must acquire.
    command = Command.objects.filter(pk=attempt.pk).first()
    state = command.state if command else "absent"
    if state != data["outcome"] or (
        command
        and (
            command.operation != "pos.checkout"
            or command.actor_id != shift.operator_id
            or command.result.get("commandId") != str(attempt.pk)
            or (state == "saved" and command.result.get("resourceId") != str(attempt.cart_id))
        )
    ):
        raise Conflict(
            "outcome_changed", "Check the checkout outcome again before acknowledging it."
        )
    attempt.outcome = state
    attempt.resolution_id = key
    advance(attempt)
    advance(shift)
    return attempt, [("pos.checkout." + state, attempt)]

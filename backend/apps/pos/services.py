from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.commands.services import Conflict, check_version
from apps.inventory.services import require_state
from apps.payments.services import cash, expected_cash

from .models import Adjustment, Shift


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
    if (
        shift.cart_set.filter(state__in=["held", "resumed"]).exists()
        or shift.adjustment_set.filter(state="pending").exists()
        or shift.salereturn_set.filter(state__in=["pending", "unsettled"]).exists()
    ):
        raise Conflict(
            "unresolved",
            "Resolve active carts, adjustments and outstanding returns before closing.",
        )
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

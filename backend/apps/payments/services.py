from django.db.models import Sum
from django.shortcuts import get_object_or_404

from apps.commands.services import Conflict, check_version, lock_key

from .models import Allocation, CashMovement, Payment, Refund, RefundObligation

MAX_PAISE = 9007199254740991


def expected_cash(shift):
    return shift.movements.aggregate(total=Sum("delta", default=0))["total"]


def cash(shift, command, kind, delta, events, **links):
    if not 0 <= expected_cash(shift) + delta <= MAX_PAISE:
        raise Conflict("drawer_limit", "Insufficient drawer cash or unsupported balance.")
    row = CashMovement.objects.create(
        shift=shift, command_id=command, kind=kind, delta=delta, **links
    )
    events.append(("pos.cash." + kind, row))


def settle(sale, tenders, events):
    if sum(t["amount"] for t in tenders) != sale.document.total:
        raise Conflict("allocation", "Allocate exactly the full payable amount.")
    references = [t["reference"] for t in tenders if "reference" in t]
    for reference in sorted(set(references)):
        lock_key("manual-tender:" + reference)
    if (
        len(set(references)) != len(references)
        or Payment.objects.filter(reference__in=references).exists()
    ):
        raise Conflict("duplicate_reference", "Each manual payment requires a unique reference.")
    summary = []
    for t in tenders:
        retained = t["method"] == "Cash"
        amount = int(t["amount"])
        received = int(t.get("tendered", amount))
        payment = Payment.objects.create(
            id=t["id"],
            sale=sale,
            amount=amount,
            method=t["method"],
            tendered=received,
            reference=t.get("reference", ""),
            status="retained" if retained else "unverified",
        )
        allocation = Allocation.objects.create(
            document=sale.document, payment=payment, amount=amount
        )
        events.extend([("pos.payment", payment), ("pos.allocation", allocation)])
        if retained:
            cash(sale.shift, sale.command_id, "sale", amount, events, payment=payment)
        summary.append(
            dict(
                id=str(payment.pk),
                method=payment.method,
                amount=str(amount),
                tendered=str(received),
                change=str(received - amount),
                status=payment.status,
            )
        )
    return summary


def reimburse(request, events):
    original = request.sale.payments.get(method="Cash")
    refund = Refund.objects.create(original=original, request=request, amount=original.amount)
    cash(request.shift, request.decision_id, "refund", -original.amount, events, refund=refund)
    events.append(("pos.refunded", refund))
    return refund


def reserve_refunds(request, events):
    payments = list(
        request.sale.payments.select_for_update(of=("self",))
        .select_related("allocation")
        .order_by("pk")
    )
    if not payments or sum(p.amount for p in payments) != request.sale.document.total:
        raise Conflict("allocation", "The payment total does not match the original receipt.")
    for payment in payments:
        if (
            not hasattr(payment, "allocation")
            or payment.allocation.document_id != request.sale.document_id
            or payment.allocation.amount != payment.amount
            or Refund.objects.filter(original=payment).exists()
            or RefundObligation.objects.filter(original=payment).exclude(state="cancelled").exists()
        ):
            raise Conflict("allocation", "The original payment is unavailable or already reserved.")
        entry = RefundObligation.objects.create(
            request=request, original=payment, amount=payment.amount
        )
        events.append(("pos.refund.pending", entry))


def decide_refunds(request, events):
    entries = list(request.obligations.select_for_update().order_by("original_id"))
    if (
        len(entries) != request.sale.payments.count()
        or not entries
        or any(e.state != "pending" for e in entries)
    ):
        raise Conflict("allocation", "Missing or previously processed refund obligation.")
    for entry in entries:
        entry.state = "cancelled" if request.state == "declined" else "approved"
        events.append(("pos.refund." + entry.state, entry))
        if request.state == "refunded":
            if len(entries) != 1 or entry.original.method != "Cash":
                raise Conflict("allocation", "Only a full cash-only refund can leave this drawer.")
            entry.settlement = reimburse(request, events)
            entry.state = "settled"
            events.append(("pos.refund.settled", entry))
        entry.save()


def electronic_only(request, entries):
    if request.state != "unsettled" or len(entries) != 1 or not request.decision_id:
        return False
    entry = entries[0]
    payment = entry.original
    return (
        entry.state == "approved"
        and payment.method in ("Card", "UPI")
        and payment.sale_id == request.sale_id
        and payment.status == "unverified"
        and hasattr(payment, "allocation")
        and payment.allocation.document_id == request.sale.document_id
        and entry.amount
        == payment.amount
        == payment.allocation.amount
        == request.sale.document.total
    )


def accept_handover(shift, key, pk, version):
    request = get_object_or_404(
        shift.salereturn_set.select_for_update(of=("self",)).select_related("sale__document"), pk=pk
    )
    check_version(request, version)
    entries = list(
        request.obligations.select_for_update(of=("self",)).select_related("original__allocation")
    )
    if not electronic_only(request, entries) or entries[0].handover_id:
        raise Conflict(
            "handover_blocked",
            "Only one outstanding full electronic payment can be handed over once.",
        )
    entry = entries[0]
    entry.handover_id = key
    entry.save()
    shift.version += 1
    shift.save()
    return request, [("pos.refund.handover", entry)]


def require_refund_clearance(shift):
    if shift.salereturn_set.filter(state="pending").exists():
        raise Conflict(
            "unresolved", "A different reviewer must decide all pending returns before closing."
        )
    for request in (
        shift.salereturn_set.filter(state="unsettled")
        .select_related("sale__document")
        .prefetch_related("obligations__original__allocation", "obligations__handover")
    ):
        entries = list(request.obligations.all())
        if not electronic_only(request, entries):
            raise Conflict(
                "unresolved",
                "A split payment or unclear refund allocation blocks closing. Review Sales → Outstanding.",
            )
        if not entries[0].handover_id:
            raise Conflict(
                "unresolved",
                "An independent reviewer must accept the electronic refund handover in Sales → Outstanding.",
            )
        acceptance = entries[0].handover
        if (
            acceptance.actor_id == shift.operator_id
            or acceptance.operation != "pos.return.handover"
            or acceptance.state != "saved"
            or acceptance.result.get("resourceId") != str(request.pk)
        ):
            raise Conflict(
                "unresolved", "Refund handover evidence is incomplete. Keep the shift open."
            )

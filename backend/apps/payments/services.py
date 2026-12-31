from django.db.models import Sum

from apps.commands.services import Conflict, lock_key

from .models import Allocation, CashMovement, Payment, Refund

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

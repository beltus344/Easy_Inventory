from dataclasses import dataclass, field
from decimal import Decimal
from uuid import UUID

from django.db.models import Case, Count, Exists, F, OuterRef, Q, Subquery, Sum, When
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.business.models import Site
from apps.commands.services import Conflict, check_version
from apps.pos.models import Allowance
from apps.products.models import SKU

from .models import Balance, Lot, Movement, Serial, StockCount, Transfer

LIMIT = Decimal("99999999999999.999999")


def ensure_retirable(sku):
    from apps.purchases.models import OrderLine, ReturnLine
    from apps.sales.models import ReturnItem

    if (
        Balance.objects.filter(sku=sku, quantity__gt=0).exclude(condition="written_off").exists()
        or Allowance.objects.filter(balance__sku=sku, grant__released_at=None).exists()
        or StockCount.objects.filter(balance__sku=sku, state="pending").exists()
        or Transfer.objects.filter(
            source__sku=sku, state__in=["pending", "approved", "dispatched"]
        ).exists()
        or ReturnItem.objects.filter(original__sku=sku, request__state="pending").exists()
        or ReturnLine.objects.filter(source__sku=sku, request__state="pending").exists()
        or OrderLine.objects.filter(
            sku=sku, order__state__in=["pending", "approved", "partial"]
        ).exists()
    ):
        raise Conflict("in_use", "Resolve all stock and outstanding operations before archiving.")


def lock_articles(ids):
    # One stable lock per SKU also covers a missing balance, new serial and catalog archive.
    keys = set(ids)
    rows = (
        SKU.objects.filter(pk__in=keys, active=True)
        .select_related("base_unit", "tax_class")
        .order_by("pk")
        .select_for_update(of=("self",))
    )
    result = {row.pk: row for row in rows}
    if result.keys() != keys:
        raise Conflict("inactive_sku", "Select an active product.")
    return result


def base_quantity(sku, amount, unit=None):
    conversion = None
    serial = sku.tracking in ("serial", "both")
    if serial and amount % 1:
        raise ValidationError("Serialized products require whole quantities.")
    if unit and unit != sku.base_unit.code:
        if hasattr(sku, "active_conversions"):
            conversion = next((c for c in sku.active_conversions if c.unit.code == unit), None)
        else:
            conversion = (
                sku.conversions.select_related("unit")
                .filter(unit__code=unit, unit__active=True, valid_to=None)
                .first()
            )
        if not conversion or amount * 10**conversion.unit.scale % 1:
            raise ValidationError("Invalid conversion or unit precision.")
        # Integer millionths keep large ratios exact even outside Decimal's default precision.
        scaled, remainder = divmod(
            int(amount * 1000000) * conversion.numerator, conversion.denominator
        )
        if remainder or scaled > 99999999999999999999:
            raise ValidationError("Conversion exceeds the supported precision or range.")
        amount = Decimal(scaled) / 1000000
    if amount * 10**sku.base_unit.scale % 1 or (serial and amount % 1):
        raise ValidationError("Check the base unit precision and serial quantity.")
    return amount, conversion


def bucket(site, sku, lot, serial, condition):
    return Balance.objects.select_for_update().get_or_create(
        site=site, sku=sku, lot=lot, serial=serial, condition=condition
    )


def identify(site, sku, data):
    batch = data.get("batch")
    expiry = data.get("expiry")
    serial = data.get("serial")
    if (
        bool(batch) != (sku.tracking in ("batch", "both"))
        or bool(expiry) != sku.expiry_tracking
        or bool(serial) != (sku.tracking in ("serial", "both"))
    ):
        raise ValidationError(
            "Supply exactly the batch, expiry and serial fields configured for this product."
        )
    lot = number = None
    if batch:
        lot, _ = Lot.objects.get_or_create(sku=sku, code=batch, defaults={"expiry": expiry})
        if lot.expiry != expiry:
            raise Conflict("batch_mismatch", "The batch has a different expiry date.")
    if serial:
        number, _ = Serial.objects.get_or_create(sku=sku, code=serial, defaults={"lot": lot})
        if number.lot_id != (lot.pk if lot else None):
            raise Conflict("serial_mismatch", "Serial belongs to another batch.")
    return bucket(site, sku, lot, number, data["condition"])


def checked_source(site, pk, version=None):
    source = get_object_or_404(Balance, site=site, pk=pk)
    lock_articles([source.sku_id])
    source = Balance.objects.select_for_update().get(pk=pk)
    if version is not None:
        check_version(source, version)
    return source


def require_state(obj, *states):
    if obj.state not in states:
        raise Conflict("invalid_state", "This operation is unavailable in the current state.")


def reservations():
    return Allowance.objects.filter(grant__released_at=None)


def reserved(balance):
    return (
        reservations()
        .filter(balance=balance)
        .aggregate(amount=Sum(F("allocated") - F("consumed"), default=Decimal(0)))["amount"]
    )


def available(source, amount):
    base_quantity(source.sku, amount)
    if amount > source.quantity - reserved(source):
        raise Conflict("insufficient_stock", "Insufficient stock in this location and condition.")
    if source.expired or source.condition != "sellable":
        raise Conflict("unavailable", "Choose unexpired, sellable stock.")


@dataclass
class Posting:
    actor: UUID
    command: UUID
    site: Site
    reason: str
    events: list = field(default_factory=list)

    def move(self, balance, delta, kind, *, entered=None, conversion=None, **links):
        after = balance.quantity + delta
        if not delta:
            raise Conflict("unchanged", "No stock change.")
        if after < 0 or after > LIMIT:
            raise Conflict("stock_limit", "Stock cannot be negative or exceed the supported range.")
        if delta < 0 and after < reserved(balance):
            raise Conflict("reserved_stock", "This stock is allocated to an offline register.")
        if balance.condition == "sellable" and delta > 0 and balance.expired:
            raise Conflict("expired", "Expired stock must be segregated.")
        if balance.serial_id and (
            after not in (0, 1)
            or (after and Balance.objects.filter(serial=balance.serial, quantity__gt=0).exists())
        ):
            raise Conflict(
                "serial_custody", "A serial identifies one unit and cannot be held twice."
            )
        # The PostgreSQL insert trigger advances this exact projection or rejects the entire command.
        effect = Movement.objects.create(
            command_id=self.command,
            balance=balance,
            ordinal=len(self.events) + 1,
            delta=delta,
            after=after,
            version=balance.version + 1,
            kind=kind,
            reason=self.reason,
            business_date=timezone.localdate(),
            code=balance.sku.code,
            entered=abs(delta) if entered is None else entered,
            unit=conversion.unit.code if conversion else balance.sku.base_unit.code,
            conversion=conversion,
            **links,
        )
        balance.quantity = after
        balance.version += 1
        self.events.append(("stock." + kind, effect))
        return effect

    def decide(self, obj, state):
        require_state(obj, "pending")
        if obj.submitted.actor_id == self.actor and state != "cancelled":
            raise PermissionDenied("A different authorized user must review this request.")
        obj.decision = self.reason
        obj.decided_id = self.command
        obj.state = state

    def observe(self, data, position=1):
        sku = lock_articles([data["sku"]])[data["sku"]]
        amount, conversion = base_quantity(sku, data["quantity"], data.get("unit"))
        balance, new = identify(self.site, sku, data)
        kind = data.get("kind")
        if (
            kind == "opening"
            and Movement.objects.filter(
                balance__site=self.site,
                balance__sku=sku,
                balance__lot=balance.lot,
                balance__serial=balance.serial,
            ).exists()
        ):
            raise Conflict(
                "already_opened", "This stock identity has movement history. Use an adjustment."
            )
        if data["expectedVersion"] != (0 if new else balance.version):
            raise Conflict(
                "stale_version",
                "Refresh the stock balance before submitting.",
                0 if new else balance.version,
            )
        if kind in (None, "set") and reserved(balance):
            raise Conflict(
                "reserved_stock", "Reconcile offline allocations before a physical count or reset."
            )
        if not kind:
            if balance.serial_id and amount > 1:
                raise ValidationError("Count one serial at a time.")
            return StockCount.objects.create(
                submitted_id=self.command,
                balance=balance,
                reason=self.reason,
                expected_version=balance.version,
                expected=balance.quantity,
                observed=amount,
                position=position,
                note=data.get("note", ""),
            )
        if kind != "opening" and balance.condition != "sellable":
            raise ValidationError(
                "Use a reviewed count or physical disposition for segregated units."
            )
        if kind == "out":
            available(balance, amount)
        delta = amount - balance.quantity if kind == "set" else -amount if kind == "out" else amount
        self.move(balance, delta, kind, entered=data["quantity"], conversion=conversion)
        return balance

    def disposition(self, data, pk, version):
        source = checked_source(self.site, pk, version)
        target = data["target"]
        if source.condition in ("transit", "written_off", target) or (
            target == "written_off" and source.condition == "sellable"
        ):
            raise ValidationError(
                "Segregate units before physical write-off. Transit and write-offs cannot be edited."
            )
        amount, _ = base_quantity(source.sku, data["quantity"])
        dest, _ = bucket(self.site, source.sku, source.lot, source.serial, target)
        self.move(source, -amount, "disposition_out")
        self.move(dest, amount, "disposition_in")
        return source

    def reconcile(self, obj):
        self.decide(obj, "reconciled")
        balance = checked_source(self.site, obj.balance_id, obj.expected_version)
        if obj.observed != balance.quantity:
            self.move(
                balance,
                obj.observed - balance.quantity,
                "reconciliation",
                count=obj,
                entered=obj.observed,
            )

    def request_transfer(self, data, position=1):
        source = checked_source(self.site, data["source"], data["expectedVersion"])
        amount, conversion = base_quantity(source.sku, data["quantity"], data.get("unit"))
        available(source, amount)
        return Transfer.objects.create(
            submitted_id=self.command,
            source=source,
            destination_id=data["destination"],
            expected_version=source.version,
            requested=amount,
            entered=data["quantity"],
            conversion=conversion,
            position=position,
            reason=self.reason,
        )

    def transfer(self, obj, action, data):
        if action == "cancel":
            return self.cancel(obj)
        if action == "approve":
            self.decide(obj, "approved")
        elif action == "dispatch":
            require_state(obj, "approved")
        else:
            require_state(obj, "dispatched")
        source = checked_source(
            obj.source.site, obj.source_id, None if action == "receive" else obj.expected_version
        )
        if action == "approve":
            obj.approved = data.get("quantity", obj.requested)
            if obj.approved > obj.requested:
                raise ValidationError("Approved units cannot exceed requested units.")
        approved = obj.approved or obj.requested
        if action != "receive":
            available(source, approved)
            if action == "approve":
                return
        transit, _ = bucket(source.site, source.sku, source.lot, source.serial, "transit")
        if action == "dispatch":
            self.move(source, -approved, "dispatch", transfer=obj)
            self.move(transit, approved, "transit_in", transfer=obj)
            obj.in_transit = approved
            obj.state = "dispatched"
        else:
            amount, conversion = base_quantity(source.sku, data["quantity"], data.get("unit"))
            if amount > obj.in_transit:
                raise Conflict("over_receipt", "Quantity exceeds remaining transit.")
            dest, _ = bucket(
                self.site,
                source.sku,
                source.lot,
                source.serial,
                "quarantined" if source.expired else "sellable",
            )
            reference = data["reference"]
            self.move(transit, -amount, "transit_out", transfer=obj, reference=reference)
            self.move(
                dest,
                amount,
                "transfer_in",
                transfer=obj,
                reference=reference,
                entered=data["quantity"],
                conversion=conversion,
            )
            obj.received += amount
            obj.in_transit -= amount
            if not obj.in_transit:
                obj.state = "received"

    def cancel(self, obj):
        require_state(obj, "pending", "approved")
        # Keep the prior decision and actor if approval preceded cancellation.
        if obj.state == "pending":
            self.decide(obj, "cancelled")
        else:
            obj.state = "cancelled"


def submit_lines(posting, data, *, transfer=False):
    # A submission command identifies the document. Position one retains the public URL.
    entries = data.get("lines") or [data]
    if transfer:
        ids = {entry["source"] for entry in entries}
        sources = Balance.objects.filter(pk__in=ids, site=posting.site)
        if len(ids) != len(entries) or sources.count() != len(entries):
            raise ValidationError("Choose each source balance once at this site.")
        lock_articles(sources.values_list("sku_id", flat=True))
    else:
        lock_articles(entry["sku"] for entry in entries)
    rows = []
    for position, entry in enumerate(entries, 1):
        if transfer:
            row = posting.request_transfer({**entry, "destination": data["destination"]}, position)
        else:
            row = posting.observe(entry, position)
        rows.append(row)
    return rows[0]


def change_lines(posting, rows, action, data):
    from .models import TransferDiscrepancy

    first = rows[0]
    if isinstance(first, StockCount):
        lock_articles(row.balance.sku_id for row in rows)
        for row in rows:
            if action == "cancel":
                posting.cancel(row)
            else:
                posting.reconcile(row)
        return

    # A fully received line may have since exhausted and archived its SKU.
    lock_articles(row.source.sku_id for row in rows if row.state != "received")
    keys = {row.pk for row in rows}
    entries = data.get("lines", [])
    selected = {item["line"]: item for item in entries}
    if len(selected) != len(entries) or not selected.keys() <= keys:
        raise ValidationError("Use distinct lines belonging to this transfer.")
    if action == "discrepancy":
        row = next((r for r in rows if r.pk == data["line"]), None)
        if row is None:
            raise ValidationError("Unknown transfer line.")
        require_state(row, "dispatched")
        amount, _ = base_quantity(row.source.sku, data["quantity"])
        if data["kind"] != "excess" and amount > row.in_transit:
            raise ValidationError("Discrepancy exceeds units in transit.")
        evidence = TransferDiscrepancy.objects.create(
            transfer=row, command_id=posting.command, kind=data["kind"], quantity=amount
        )
        posting.events.append(("stock.discrepancy.recorded", evidence))
        return
    if action == "approve" and entries and selected.keys() != keys:
        raise ValidationError("Review all requested quantities.")
    if action == "receive":
        if not selected:
            if len(rows) != 1:
                raise ValidationError("Identify each received transfer line.")
            selected[first.pk] = data
        if Movement.objects.filter(
            transfer__submitted_id=first.submitted_id,
            kind="transfer_in",
            reference=data["reference"],
        ).exists():
            raise Conflict("duplicate_delivery", "This delivery has already been received.")
    for row in rows:
        if action == "receive" and row.pk not in selected:
            continue
        posting.transfer(row, action, {**data, **selected.get(row.pk, {})})


def eligible_stock(queryset, *, allocated=False):
    if not allocated:
        held = (
            reservations()
            .filter(balance_id=OuterRef("pk"))
            .values("balance_id")
            .annotate(total=Sum(F("allocated") - F("consumed")))
            .values("total")
        )
        queryset = queryset.annotate(
            free=F("quantity") - Coalesce(Subquery(held), Decimal(0))
        ).filter(free__gt=0)
    return queryset.filter(
        Q(lot__expiry=None) | Q(lot__expiry__gte=timezone.localdate()),
        condition="sellable",
        quantity__gt=0,
        sku__active=True,
    ).order_by("sku__code", "lot__expiry", "created_at", "pk")


def reconcile_stock(queryset):
    # Compare the projection and its evidence in one PostgreSQL statement.
    history = Movement.objects.filter(balance_id=OuterRef("pk"))
    transit = (
        history.filter(kind="transit_in")
        .values("balance")
        .annotate(total=Sum("transfer__in_transit"))
        .values("total")
    )
    custody = Balance.objects.filter(serial_id=OuterRef("serial_id"), quantity__gt=0).exclude(
        pk=OuterRef("pk")
    )
    missing_dispatch = Transfer.objects.filter(source_id=OuterRef("pk"), in_transit__gt=0).exclude(
        movement__kind="transit_in"
    )
    totals = queryset.annotate(
        ledger=Sum("movement__delta", default=0),
        legs=Count("movement"),
        latest=Coalesce(Subquery(history.order_by("-version").values("after")[:1]), Decimal(0)),
        transit=Coalesce(Subquery(transit), Decimal(0)),
    )
    discrepancy = (
        ~Q(ledger=F("quantity"))
        | ~Q(latest=F("quantity"))
        | ~Q(version=F("legs") + 1)
        | (Q(condition="transit") & ~Q(transit=F("quantity")))
        | Exists(missing_dispatch)
        | (
            Q(serial__isnull=False)
            & (
                ~Q(serial__sku=F("sku"))
                | (Q(quantity__gt=0) & Exists(custody))
                | Q(serial__lot__isnull=True, lot__isnull=False)
                | Q(serial__lot__isnull=False, lot=None)
                | (Q(serial__lot__isnull=False, lot__isnull=False) & ~Q(serial__lot=F("lot")))
            )
        )
        | (Q(lot__isnull=False) & ~Q(lot__sku=F("sku")))
    )
    return totals.annotate(discrepancy=Case(When(discrepancy, then=True), default=False))

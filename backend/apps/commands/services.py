import hashlib
import json
import re
from uuid import UUID, uuid4

from django.db import IntegrityError, connection, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.access.policy import actions, branches, sites, warehouses
from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.business.models import Installation, Site, TerminalSite
from apps.pos.models import CheckoutAttempt

from .models import Command


class Conflict(Exception):
    def __init__(self, code, detail, version=None):
        self.code = code
        self.detail = detail
        self.version = version


def authorize(user, required, context):
    grants = actions(user)
    if not set(required) <= grants or not branches(user).exists():
        raise PermissionDenied()
    branch, site, terminal = (context.get(key) for key in ("branch", "site", "terminal"))
    if branch and not branches(user).filter(pk=branch).exists():
        raise PermissionDenied()
    if site:
        location = Site.objects.filter(pk=site, branch_id=branch, active=True).first()
        if not location or (
            location.warehouse_id and not warehouses(user).filter(pk=location.warehouse_id).exists()
        ):
            raise PermissionDenied()
    if terminal and (
        "terminal_context" not in required
        or "terminal_context" not in grants
        or (
            "pos_use" in required
            and not user.terminalaccess_set.filter(terminal_id=terminal).exists()
        )
        or not TerminalSite.objects.filter(
            branch_id=branch,
            site_id=site,
            terminal_id=terminal,
            terminal__active=True,
            enabled=True,
        ).exists()
    ):
        raise PermissionDenied()
    return grants


def reauthorize(user, command):
    if command.other_site_id and not sites(user).filter(pk=command.other_site_id).exists():
        raise PermissionDenied()
    if user.pk != command.actor_id:
        raise PermissionDenied()
    authorize(
        user,
        command.required_actions,
        dict(branch=command.branch_id, terminal=command.terminal_id, site=command.site_id),
    )


def expected_version(request):
    header = request.headers.get("If-Match", "")
    if not re.fullmatch(r'([1-9][0-9]{0,18}|"[1-9][0-9]{0,18}")', header):
        raise ValidationError({"version": "Supply the current version in If-Match."})
    return int(header.strip('"'))


def check_version(instance, version):
    if instance.version != version:
        raise Conflict(
            "stale_version", "This record changed. Refresh before saving.", instance.version
        )


def lock_key(key):
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", [key])


def command_fingerprint(operation, target, version, context, values):
    envelope = [1, operation, target, version, context, values]
    canonical = json.dumps(
        envelope, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str
    )
    return hashlib.sha256(canonical.encode()).hexdigest()


@transaction.atomic
def execute(
    request,
    operation,
    required,
    values,
    apply,
    *,
    target=None,
    version=None,
    created=False,
    other_site=None,
    reason="",
):
    command_id = values.pop("commandId", None)
    try:
        key = UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError as exc:
        raise ValidationError({"commandId": "A UUID Idempotency-Key is required."}) from exc
    if key != command_id:
        raise ValidationError({"commandId": "Must match Idempotency-Key."})
    context = values.pop("context", {})
    actor = User.objects.select_for_update().get(pk=request.user.pk)
    if not actor.is_active or actor.auth_epoch != request.user.auth_epoch:
        raise PermissionDenied()
    authorize(actor, required, context)
    if other_site and not sites(actor).filter(pk=other_site).exists():
        raise PermissionDenied()
    installation = Installation.objects.get(completed_at__isnull=False)
    fingerprint = command_fingerprint(operation, target, version, context, values)
    # The row may not exist yet. The next statement sees the committed winner at READ COMMITTED.
    lock_key("command:" + str(key))
    existing = Command.objects.filter(pk=key).first()
    if existing:
        reauthorize(actor, existing)
        if existing.installation_id != installation.id or fingerprint != existing.payload_hash:
            return Response(
                dict(
                    code="duplicate_mismatch",
                    detail="Command ID already used with different input.",
                    requestId=str(request.request_id),
                    commandId=str(key),
                    retryable=False,
                ),
                status=409,
            )
        return Response(existing.result, status=existing.http_status)
    # A prepared checkout reserves its future command ID. Even an unrelated
    # conflict must not claim it and strand the cashier's shift.
    if operation != "pos.checkout" and CheckoutAttempt.objects.filter(pk=key).exists():
        raise ValidationError(
            {"commandId": "This UUID is reserved for checkout. Use a separate command ID."}
        )
    started = timezone.now()
    audit_id = uuid4()
    try:
        with transaction.atomic():
            try:
                resource, events = apply(values)
            except IntegrityError as exc:
                if getattr(exc.__cause__, "sqlstate", None) != "23505":
                    raise
                raise Conflict(
                    "duplicate", "A record with this identifier already exists."
                ) from exc
    except Conflict as exc:
        status = 412 if exc.version is not None else 409
        state = "conflict"
        result = dict(
            code=exc.code,
            detail=exc.detail,
            commandId=str(key),
            requestId=str(request.request_id),
            retryable=False,
        )
        if exc.version is not None:
            result["currentVersion"] = exc.version
        events = [("command.conflict", None)]
    else:
        state = "saved"
        status = 201 if created else 200
        result = dict(
            commandId=str(key),
            resourceId=str(resource.pk),
            version=resource.version,
            status=state,
            auditId=str(audit_id),
            postedAt=timezone.now().isoformat(),
        )
    command = Command.objects.create(
        id=key,
        installation=installation,
        actor=actor,
        operation=operation,
        required_actions=sorted(required),
        payload_hash=fingerprint,
        state=state,
        result=result,
        http_status=status,
        created_at=started,
        completed_at=timezone.now(),
        business_date=timezone.localdate(),
        branch_id=context.get("branch"),
        site_id=context.get("site"),
        other_site_id=other_site,
        reason=reason,
        terminal_id=context.get("terminal"),
    )
    AuditEvent.objects.bulk_create(
        [
            AuditEvent(
                id=audit_id if index == 0 else uuid4(),
                command=command,
                actor=actor,
                request_id=request.request_id,
                action=action,
                entity=(obj or command)._meta.label_lower,
                entity_id=str((obj or command).pk),
            )
            for index, (action, obj) in enumerate(events)
        ]
    )
    return Response(result, status=status)

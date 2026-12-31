from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.audit.models import AuditEvent, record
from apps.commands.models import Command
from apps.commands.services import Conflict, authorize, execute, reauthorize
from apps.inventory.models import Balance
from apps.inventory.services import eligible_stock

from . import offline
from . import serializers as dto
from .models import CheckoutAttempt, OfflineGrant, Submission
from .services import locations, locked_shift
from .views import Register, shifts, validated


def operate(request, form, name, review, apply):
    data = validated(form, request.data)
    scope, key = data["context"], data["commandId"]

    def commit(values):
        shift = locked_shift(request.user, scope, values["shift"], review=review)
        if name == "issue":
            return offline.issue(shift, key, values["allocations"], scope)
        grant = get_object_or_404(
            OfflineGrant.objects.select_for_update(), pk=values["grant"], shift=shift
        )
        return apply(grant, values)

    return execute(
        request,
        "offline." + name,
        offline.REVIEW if review else offline.CASHIER,
        data,
        commit,
        reason=data.get("reason", ""),
    )


SHIFT = OpenApiParameter("shift", OpenApiTypes.UUID, required=True)


def selected(request):
    pk = serializers.UUIDField().run_validation(request.query_params.get("shift"))
    shift = get_object_or_404(
        shifts(request.user).select_related("operator", "branch__installation"), pk=pk
    )
    scope = dict(branch=shift.branch_id, site=shift.site_id, terminal=shift.terminal_id)
    authorize(
        request.user,
        offline.CASHIER if shift.operator_id == request.user.pk else offline.REVIEW,
        scope,
    )
    return shift


class Offline(Register):
    pagination_class = None
    grant = "pos_use"

    @extend_schema(request=dto.IssueGrant, responses=dto.Issued)
    @action(methods=["post"], detail=False)
    @transaction.atomic
    def issue(self, request):
        response = operate(request, dto.IssueGrant, "issue", True, None)
        if response.status_code == 200:
            grant = OfflineGrant.objects.select_for_update().get(pk=response.data["resourceId"])
            if offline.state(grant) == "pairing":
                response.data = {**response.data, "pairing": offline.pairing(grant)}
        response["Cache-Control"] = "private, no-store"
        return response

    @extend_schema(request=dto.Enroll, responses=dto.Enrolled)
    @action(methods=["post"], detail=False)
    @transaction.atomic
    def enroll(self, request):
        response = operate(request, dto.Enroll, "enroll", False, offline.enroll)
        if response.status_code == 200:
            grant = OfflineGrant.objects.select_for_update().get(pk=response.data["resourceId"])
            if offline.state(grant) == "active":
                response.data = {
                    **response.data,
                    "verificationKey": offline.verification_key(grant).hex(),
                }
        response["Cache-Control"] = "private, no-store"
        return response

    @extend_schema(request=dto.RecoveryCheck, responses=dto.Outcome)
    @action(methods=["post"], detail=False)
    def recovery(self, request):
        return operate(request, dto.RecoveryCheck, "recovery", False, offline.recovery)

    @extend_schema(request=dto.GrantReview, responses=dto.Outcome)
    @action(methods=["post"], detail=False)
    def review(self, request):
        return operate(request, dto.GrantReview, "review", True, offline.review)

    @extend_schema(request=dto.Manifest, responses=dto.Outcome)
    @action(methods=["post"], detail=False)
    def seal(self, request):
        return operate(request, dto.Manifest, "seal", False, offline.seal)

    @extend_schema(
        parameters=[SHIFT, OpenApiParameter("search", str)], responses=dto.BalanceOption(many=True)
    )
    @action(detail=False)
    def stock(self, request):
        shift = selected(request)
        if shift.operator_id == request.user.pk:
            raise PermissionDenied()
        authorize(request.user, {"pos_review", "stock_read"}, {})
        qs = eligible_stock(Balance.objects.filter(site=shift.site)).select_related(
            "sku__base_unit", "lot", "serial"
        )
        if term := request.query_params.get("search"):
            qs = qs.filter(sku__code__icontains=term)
        return Response(
            [
                dict(
                    balance=b.pk,
                    version=b.version,
                    available=str(b.free),
                    sku=b.sku.code,
                    unit=b.sku.base_unit.code,
                    batch=b.lot.code if b.lot else "",
                    serial=b.serial.code if b.serial else "",
                )
                for b in qs[:100]
            ]
        )

    @extend_schema(parameters=[SHIFT], responses=dto.GrantState)
    @action(detail=False)
    def status(self, request):
        shift = selected(request)
        grant = OfflineGrant.objects.filter(shift=shift).first()
        if not grant:
            return Response(dict(grant=None, state="none"))
        rows = grant.submissions.select_related("command").order_by(
            "sequence", "command__created_at"
        )
        return Response(
            dict(
                reviews=[
                    dict(
                        reason=e.command.reason, action=e.action, actor=e.actor_id, at=e.created_at
                    )
                    for e in AuditEvent.objects.filter(
                        entity_id=str(grant.pk), command__operation="offline.review"
                    )
                    .select_related("command")
                    .order_by("-created_at")[:20]
                ],
                grant=grant.pk,
                device=grant.device,
                state=offline.state(grant),
                version=grant.version,
                enrolled=grant.enrolled_at,
                expires=grant.expires,
                lastSync=grant.last_sync,
                manifest=grant.manifest,
                allowances=[
                    dict(
                        allowance=a.pk,
                        sku=a.snapshot["sku"],
                        batch=a.snapshot["batch"],
                        serial=a.snapshot["serial"],
                        allocated=str(a.allocated),
                        consumed=str(a.consumed),
                        remaining=str(a.allocated - a.consumed),
                        version=a.version,
                    )
                    for a in grant.allowances.all()
                ],
                submissions=[
                    dict(
                        id=s.pk,
                        sequence=s.sequence,
                        amount=s.payload["tender"]["amount"],
                        state=s.command.state,
                        detail=s.command.result.get("detail", ""),
                        lines=s.payload["lines"] if not s.accepted else [],
                    )
                    for s in rows
                ],
            )
        )

    @extend_schema(
        parameters=[
            SHIFT,
            OpenApiParameter("cursor", str),
            OpenApiParameter("X-Device-Proof", str, location="header", required=True),
        ],
        responses=dto.FeedResult,
    )
    @action(detail=False)
    @transaction.atomic
    def catalog(self, request):
        shift = selected(request)
        grant = get_object_or_404(OfflineGrant.objects.select_for_update(), shift=shift)
        if (
            shift.operator_id != request.user.pk
            or shift.state != "open"
            or offline.state(grant) != "active"
        ):
            raise PermissionDenied()
        proof = serializers.RegexField("^[a-f0-9]{64}$").run_validation(
            request.headers.get("X-Device-Proof")
        )
        offline.verify(grant, "catalog:" + str(grant.pk), proof)
        try:
            offline.policy(shift)
        except Conflict as exc:
            raise PermissionDenied(exc.detail) from exc
        evidence = offline.canonical(
            offline.catalog_page(grant, request.query_params.get("cursor"))
        )
        return Response(
            dict(evidence=evidence, signature=offline.mac(grant, evidence, purpose="verify")),
            headers={"Cache-Control": "private, no-store"},
        )


def outcome(row):
    c = row.command
    return Response(
        dict(
            **c.result,
            fingerprint=row.fingerprint,
            sequence=row.sequence,
            grant=str(row.grant_id),
            amount=row.payload["tender"]["amount"],
        ),
        status=c.http_status if not row.accepted else 200,
    )


class Synchronization(Register):
    grant = "pos_checkout"
    lookup_url_kwarg = "commandId"

    @extend_schema(responses=dto.SyncResult)
    def retrieve(self, request, commandId):
        row = get_object_or_404(
            Submission.objects.select_related("command"), pk=commandId, command__actor=request.user
        )
        reauthorize(request.user, row.command)
        return outcome(row)

    @extend_schema(request=dto.LocalSale, responses={200: dto.SyncResult})
    @transaction.atomic
    def create(self, request):
        data = validated(dto.LocalSale, request.data)
        scope, key = data["context"], data["commandId"]
        grant = get_object_or_404(
            OfflineGrant.objects.select_related("shift__branch"),
            pk=data["grant"],
            device=data["device"],
            shift_id=data["shift"],
            shift__operator=request.user,
            **{"shift__" + k: v for k, v in locations(scope).items()},
        )
        if (
            data["operator"] != request.user.pk
            or data["installation"] != grant.shift.branch.installation_id
        ):
            raise PermissionDenied()
        payload = {k: v for k, v in request.data.items() if k != "proof"}
        fingerprint = offline.digest(payload)
        offline.verify(grant, "sale:" + offline.canonical(payload), data["proof"])

        def post(values):
            shift = locked_shift(request.user, scope, data["shift"])
            active = OfflineGrant.objects.select_for_update().get(pk=grant.pk)
            if CheckoutAttempt.objects.filter(pk=key).exists():
                raise PermissionDenied()
            try:
                return offline.post(shift, active, data, payload)
            except ValidationError as exc:
                raise Conflict(
                    "invalid_sale", "Check base units, exact quantities and serial custody."
                ) from exc

        response = execute(
            request,
            "pos.checkout",
            offline.CASHIER,
            dict(commandId=key, context=scope, offlineFingerprint=fingerprint),
            post,
        )
        if response.data.get("code") == "duplicate_mismatch":
            record(request, "offline.mismatch", grant, command=Command.objects.get(pk=key))
            return response
        row, new = Submission.objects.get_or_create(
            command_id=key,
            defaults=dict(
                grant=grant,
                sequence=data["sequence"],
                accepted=response.status_code == 200,
                payload=payload,
                fingerprint=fingerprint,
            ),
        )
        if not new or not row.accepted:
            record(
                request,
                "offline.duplicate" if not new else "offline.conflict",
                grant,
                command=row.command,
            )
        return outcome(row)

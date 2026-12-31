from django.conf import settings
from django.db.models import BigIntegerField, OuterRef, Prefetch, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response

from apps.access.policy import actions, sites
from apps.business.models import Registration, TerminalSite
from apps.commands.serializers import Outcome
from apps.commands.services import Conflict, authorize, execute, expected_version
from apps.payments.models import Payment, Refund
from apps.payments.services import accept_handover
from apps.sales import services as sales
from apps.sales.models import ReturnItem, Sale, SaleReturn

from . import serializers as dto
from . import services
from .models import Adjustment, Cart, CheckoutAttempt, Shift


def shifts(user, *, own=False):
    qs = Shift.objects.filter(site__in=sites(user))
    if own or "pos_review" not in actions(user):
        qs = qs.filter(operator=user, terminal__terminalaccess__user=user)
    return qs


def validated(cls, data):
    form = cls(data=data)
    form.is_valid(raise_exception=True)
    return form.validated_data


def run(
    request,
    form,
    operation,
    grant,
    apply,
    *,
    pk=None,
    review=False,
    created=False,
    shift_target=False,
):
    data = validated(form, request.data)
    scope, key = data["context"], data["commandId"]
    version = expected_version(request) if pk and operation != "movement" else None
    required = {"terminal_context", "pos_review" if review else "pos_use", grant}
    if operation == "return.approve":
        required.add("refund_cash")
    if operation == "movement" and data["kind"] == "adjustment":
        required.add("pos_adjust")

    def commit(values):
        if operation == "open":
            return services.open_shift(request.user, scope, key, values)
        shift = services.locked_shift(
            request.user,
            scope,
            pk if shift_target else values["shift"],
            review=review,
            pending=operation == "approve",
        )
        return apply(shift, key, values, version)

    return execute(
        request,
        "pos." + operation,
        required,
        data,
        commit,
        target=pk,
        version=version,
        created=created,
        reason=data.get("reason", ""),
    )


class Register(viewsets.GenericViewSet):
    lookup_value_converter = "uuid"

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if settings.PRODUCTION:
            raise PermissionDenied("Local connected registers only.")
        if request.method in ("GET", "HEAD"):
            authorize(request.user, {self.grant}, {})

    def filtered(self, query, **fields):
        for key, path in fields.items():
            raw = self.request.query_params.get(key)
            if raw:
                if key != "state":
                    raw = serializers.UUIDField().run_validation(raw)
                query = query.filter(**{path: raw})
        return query


class Terminals(Register):
    serializer_class = dto.TerminalOption
    grant = "pos_use"

    @extend_schema(parameters=[OpenApiParameter("review", bool)])
    def list(self, request):
        qs = (
            TerminalSite.objects.filter(
                site__in=sites(request.user), enabled=True, terminal__active=True
            )
            .select_related("terminal", "site", "branch")
            .order_by("terminal__name", "site__code", "pk")
        )
        if request.query_params.get("review") == "true":
            authorize(request.user, {"pos_review"}, {})
        else:
            qs = qs.filter(terminal__terminalaccess__user=request.user)
        registered = Registration.objects.exists()
        return self.get_paginated_response(
            [
                dict(
                    id=t.pk,
                    terminal=t.terminal_id,
                    branch=t.branch_id,
                    site=t.site_id,
                    name=t.terminal.name,
                    location=t.branch.name + " · " + t.site.code,
                    registered=registered,
                )
                for t in self.paginate_queryset(qs)
            ]
        )


class Products(Register):
    serializer_class = dto.Offer
    grant = "pos_use"

    @extend_schema(
        parameters=[dto.Till, OpenApiParameter("barcode", str), OpenApiParameter("search", str)]
    )
    def list(self, request):
        params = request.query_params
        scope = validated(dto.Till, {k: params.get(k) for k in ("branch", "site", "terminal")})
        authorize(request.user, {"pos_use", "terminal_context"}, scope)
        query = sales.catalog().order_by("product__name", "code", "pk")
        if "barcode" in params:
            barcode = serializers.CharField(max_length=64).run_validation(params["barcode"])
            query = query.filter(barcodes__value=barcode, barcodes__active=True)
            if query.count() != 1:
                raise NotFound("No unique exact barcode match.")
        elif term := params.get("search", "").strip():
            query = query.filter(
                Q(product__name__icontains=term)
                | Q(code__icontains=term)
                | Q(variant__icontains=term)
            )
        return self.get_paginated_response(
            list(sales.availability(self.paginate_queryset(query), scope["site"]))
        )


class RegisterSale(Register):
    @extend_schema(request=dto.Quote, responses=dto.Quoted)
    @action(detail=False, methods=["post"])
    def quote(self, request):
        data = validated(dto.Quote, request.data)
        scope = data["context"]
        authorize(request.user, {"terminal_context", "pos_use", "pos_checkout"}, scope)
        shift = get_object_or_404(
            Shift.objects.select_related("branch__installation", "site"),
            pk=data["shift"],
            state="open",
            operator=request.user,
            **services.locations(scope),
        )
        try:
            total, lines, _ = sales.calculate(shift, data)
        except Conflict as exc:
            return Response(
                dict(code=exc.code, detail=exc.detail, requestId=str(request.request_id)),
                status=409,
            )
        return Response(
            dict(total=str(total), gross=[str(line.gross) for line, _ in lines], tax="0")
        )

    @extend_schema(request=dto.Prepare, responses={201: Outcome})
    @action(detail=False, methods=["post"])
    def prepare(self, request):
        return run(
            request,
            dto.Prepare,
            "prepare",
            "pos_checkout",
            lambda shift, key, d, v: services.prepare_checkout(shift, key, d),
            created=True,
        )

    @extend_schema(request=dto.Resolution, responses=Outcome)
    @action(detail=False, methods=["post"])
    def resolve(self, request):
        return run(
            request,
            dto.Resolution,
            "resolve",
            "pos_checkout",
            lambda shift, key, d, v: services.resolve_checkout(shift, key, d),
        )

    @extend_schema(request=dto.Checkout, responses={201: Outcome})
    @action(detail=False, methods=["post"])
    def checkout(self, request):
        return run(
            request,
            dto.Checkout,
            "checkout",
            "pos_checkout",
            lambda shift, key, data, v: sales.checkout(shift, key, data),
            created=True,
        )


class Shifts(Register):
    grant = "pos_use"
    serializer_class = dto.ShiftDetail

    @extend_schema(parameters=[OpenApiParameter("state", str), OpenApiParameter("own", bool)])
    def list(self, request):
        qs = (
            shifts(request.user, own=request.query_params.get("own") == "true")
            .select_related("terminal", "operator", "site")
            .prefetch_related(
                Prefetch(
                    "attempts",
                    queryset=CheckoutAttempt.objects.filter(resolution=None),
                    to_attr="unconfirmed",
                )
            )
            .annotate(cash_total=Coalesce("expected", Sum("movements__delta")))
            .order_by("-created_at", "pk")
        )
        if request.query_params.get("state") == "active":
            qs = qs.filter(closed_at=None)
        else:
            qs = self.filtered(qs, state="state")
        return self.get_paginated_response(
            self.get_serializer(self.paginate_queryset(qs), many=True).data
        )

    @extend_schema(request=dto.Opening, responses={201: Outcome})
    @action(detail=False, methods=["post"])
    def open(self, request):
        return run(request, dto.Opening, "open", "pos_shift", None, created=True)

    @extend_schema(request=dto.Closing, responses=Outcome)
    @action(detail=True, methods=["post"])
    def close(self, request, pk):
        return run(
            request,
            dto.Closing,
            "close",
            "pos_shift",
            services.close_shift,
            pk=pk,
            shift_target=True,
        )

    @extend_schema(request=dto.Reason, responses=Outcome)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk):
        return run(
            request,
            dto.Reason,
            "approve",
            "pos_review",
            lambda shift, key, d, v: services.approve_shift(shift, key, v),
            pk=pk,
            review=True,
            shift_target=True,
        )

    @extend_schema(responses=dto.CashEntry(many=True))
    @action(detail=True, methods=["get"])
    def movements(self, request, pk):
        shift = get_object_or_404(shifts(request.user), pk=pk)
        qs = shift.movements.select_related("command")
        return self.get_paginated_response(
            dto.CashEntry(self.paginate_queryset(qs), many=True).data
        )

    @extend_schema(request=dto.DrawerInput, responses=Outcome)
    @movements.mapping.post
    def record(self, request, pk):
        return run(
            request,
            dto.DrawerInput,
            "movement",
            "pos_cash",
            lambda shift, key, d, v: services.movement(shift, key, d),
            pk=pk,
            shift_target=True,
        )


class Carts(mixins.ListModelMixin, Register):
    grant = "pos_cart"
    serializer_class = dto.Held

    def get_queryset(self):
        return Cart.objects.filter(
            shift__in=shifts(self.request.user, own=True),
            shift__state="open",
            state__in=["held", "resumed"],
        )

    @extend_schema(request=dto.Hold, responses={201: Outcome})
    def create(self, request):
        return run(
            request,
            dto.Hold,
            "hold",
            "pos_cart",
            lambda shift, key, d, v: sales.hold(shift, d),
            created=True,
        )

    @extend_schema(request=dto.OnShift, responses=Outcome)
    @action(detail=True, methods=["post"])
    def resume(self, request, pk):
        return run(
            request,
            dto.OnShift,
            "resume",
            "pos_cart",
            lambda shift, key, d, v: sales.change_cart(shift, pk, v, True),
            pk=pk,
        )

    @extend_schema(request=dto.OnShift, responses=Outcome)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk):
        return run(
            request,
            dto.OnShift,
            "cancel",
            "pos_cart",
            lambda shift, key, d, v: sales.change_cart(shift, pk, v, False),
            pk=pk,
        )


class Sales(mixins.ListModelMixin, mixins.RetrieveModelMixin, Register):
    grant = "sales_read"

    def get_serializer_class(self):
        return dto.Receipt if self.action == "retrieve" else dto.SaleDetail

    @extend_schema(parameters=[OpenApiParameter("sale", str), OpenApiParameter("shift", str)])
    def list(self, *args, **kwargs):
        return super().list(*args, **kwargs)

    def get_queryset(self):
        returned = SaleReturn.objects.filter(sale=OuterRef("pk")).exclude(state="declined")
        qs = (
            Sale.objects.filter(shift__in=shifts(self.request.user))
            .select_related("shift__terminal", "shift__operator", "document")
            .annotate(returned=Subquery(returned.values("state")[:1]))
        )
        if self.action == "retrieve":
            qs = qs.select_related("document__snapshot")
        return self.filtered(qs, shift="shift", sale="pk")


class Payments(mixins.ListModelMixin, Register):
    grant = "payments_read"
    serializer_class = dto.PaymentDetail

    @extend_schema(parameters=[OpenApiParameter("sale", str)])
    def list(self, *args, **kwargs):
        return super().list(*args, **kwargs)

    def get_queryset(self):
        return self.filtered(
            Payment.objects.filter(sale__shift__in=shifts(self.request.user))
            .select_related("allocation")
            .annotate(
                reserved=Sum(
                    "refundobligation__amount",
                    filter=Q(refundobligation__state__in=["pending", "approved"]),
                    default=0,
                ),
                refunded=Coalesce("refund__amount", 0, output_field=BigIntegerField()),
            )
            .order_by("-created_at", "pk"),
            sale="sale",
        )


class Refunds(mixins.ListModelMixin, Register):
    grant = "payments_read"
    serializer_class = dto.RefundDetail

    def get_queryset(self):
        return (
            Refund.objects.filter(request__shift__in=shifts(self.request.user))
            .select_related("original")
            .order_by("-created_at", "pk")
        )


class Reviews(mixins.ListModelMixin, Register):
    grant = "pos_use"

    @extend_schema(parameters=[OpenApiParameter("state", str)])
    def list(self, *args, **kwargs):
        return super().list(*args, **kwargs)

    def get_queryset(self):
        qs = self.rows.filter(shift__in=shifts(self.request.user)).select_related(
            "submitted", "shift__operator", "shift__terminal"
        )
        return self.filtered(qs, state="state")

    def decide(self, request, pk, approve):
        verb = "approve" if approve else "decline"

        def apply(shift, key, data, v):
            if self.subject == "return":
                return sales.review_return(shift, request.user, key, pk, v, approve)
            return services.review_adjustment(shift, key, pk, v, approve)

        return run(
            request,
            dto.Decision,
            self.subject + "." + verb,
            self.review_grant,
            apply,
            pk=pk,
            review=True,
        )

    @extend_schema(request=dto.Decision, responses=Outcome)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk):
        return self.decide(request, pk, True)

    @extend_schema(request=dto.Decision, responses=Outcome)
    @action(detail=True, methods=["post"])
    def decline(self, request, pk):
        return self.decide(request, pk, False)


class Adjustments(Reviews):
    serializer_class = dto.AdjustmentDetail
    rows = Adjustment.objects
    subject = "adjustment"
    review_grant = "pos_review"


class Returns(Reviews):
    serializer_class = dto.SaleReturnDetail
    rows = (
        SaleReturn.objects.select_related("sale__document", "decision")
        .prefetch_related(
            "lines__original", "obligations__original__allocation", "obligations__handover__actor"
        )
        .annotate(
            goods_condition=Subquery(
                ReturnItem.objects.filter(request=OuterRef("pk")).values("condition")[:1]
            )
        )
    )
    subject = "return"
    review_grant = "return_review"

    @extend_schema(request=dto.Decision, responses=Outcome)
    @action(detail=True, methods=["post"])
    def handover(self, request, pk):
        return run(
            request,
            dto.Decision,
            "return.handover",
            "return_review",
            lambda shift, key, d, v: accept_handover(shift, key, pk, v),
            pk=pk,
            review=True,
        )

    @extend_schema(request=dto.PhysicalReturn, responses={201: Outcome})
    def create(self, request):
        return run(
            request,
            dto.PhysicalReturn,
            "return.request",
            "return_request",
            lambda shift, key, d, v: sales.request_return(shift, key, d, shifts(request.user)),
            created=True,
        )

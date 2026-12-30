from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiTypes,
    PolymorphicProxySerializer,
    extend_schema,
)
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.views import APIView

from apps.access.policy import sites
from apps.business.models import Site
from apps.commands.serializers import Outcome
from apps.commands.services import authorize, check_version, execute, expected_version

from . import serializers as dto
from .models import Balance, Movement, StockCount, Transfer
from .services import Posting, change_lines, eligible_stock, reconcile_stock, submit_lines

MATCH = [OpenApiParameter("If-Match", str, location="header", required=True)]
SITE = OpenApiParameter("site", OpenApiTypes.UUID)


def document_schema(name, sheet, legacy):
    return PolymorphicProxySerializer(
        component_name=name, serializers=[sheet, legacy], resource_type_field_name=None
    )


def parse(form, request):
    serializer = form(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def run(request, data, operation, grant, change, *, pk=None, peer=None, extra=()):
    context = data["context"]
    command = data["commandId"]
    scope = "purchase" if operation.startswith("purchase.") else "stock"
    required = {scope + "_read", grant, *extra}
    if scope == "purchase":
        required.update({"supplier_read", "cost_read"})
    version = expected_version(request) if pk else None

    def apply(values):
        allowed = sites(request.user)
        site = get_object_or_404(allowed.select_related("branch"), pk=context["site"])
        if peer:
            other = get_object_or_404(allowed.select_related("branch"), pk=peer)
            if other.pk == site.pk or other.branch.registration_id != site.branch.registration_id:
                raise ValidationError("Choose distinct sites under the same registration.")
        posting = Posting(request.user.pk, command, site, values["reason"])
        obj = change(posting, values, version)
        return obj, [(operation, obj), *posting.events]

    return execute(
        request,
        operation,
        required,
        data,
        apply,
        target=pk,
        version=version,
        created=not pk,
        other_site=peer,
        reason=data["reason"],
    )


class StockList(mixins.ListModelMixin, viewsets.GenericViewSet):
    lookup_value_converter = "uuid"
    required = {"stock_read"}
    site_field = "site"
    filter_backends = [SearchFilter]

    def scoped(self):
        query = self.request.query_params
        if "warehouse" in query:
            raise PermissionDenied()
        context = {
            name: serializers.UUIDField().run_validation(query[name])
            for name in ("branch", "site")
            if name in query
        }
        authorize(self.request.user, self.required, {})
        allowed = sites(self.request.user)
        if "branch" in context:
            allowed = allowed.filter(branch_id=context["branch"])
        if "site" in context:
            allowed = allowed.filter(pk=context["site"])
        if context and not allowed.exists():
            raise PermissionDenied()
        return allowed

    def get_queryset(self):
        return super().get_queryset().filter(**{self.site_field + "__in": self.scoped()})

    @extend_schema(parameters=[SITE, OpenApiParameter("branch", OpenApiTypes.UUID)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)


class Sites(StockList):
    queryset = Site.objects.select_related("warehouse", "branch").order_by("branch__name", "code")
    site_field = "pk"
    serializer_class = dto.SiteDetail
    search_fields = ["branch__name", "warehouse__name", "code"]


class Balances(StockList):
    queryset = Balance.objects.select_related(
        "lot", "serial", "sku__base_unit", "sku__product"
    ).order_by("sku__code", "lot__expiry", "created_at", "pk")
    serializer_class = dto.BalanceDetail
    search_fields = ["sku__code", "sku__product__name", "lot__code", "serial__code"]

    @extend_schema(
        parameters=[
            SITE,
            OpenApiParameter("branch", OpenApiTypes.UUID),
            OpenApiParameter("sku", OpenApiTypes.UUID),
            OpenApiParameter("eligible", bool),
            OpenApiParameter("barcode", str),
        ]
    )
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if "sku" in params:
            qs = qs.filter(sku_id=serializers.UUIDField().run_validation(params["sku"]))
        if "barcode" in params:
            authorize(self.request.user, {"catalog_read"}, {})
            qs = qs.filter(sku__barcodes__value=params["barcode"], sku__barcodes__active=True)
        if "eligible" in params and serializers.BooleanField().run_validation(params["eligible"]):
            qs = eligible_stock(qs)
        return qs

    @extend_schema(request=dto.Disposition, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def disposition(self, request, pk=None):
        return run(
            request,
            parse(dto.Disposition, request),
            "stock.disposition",
            "stock_dispose",
            lambda p, d, v: p.disposition(d, pk, v),
            pk=pk,
        )


class Movements(StockList):
    queryset = Movement.objects.select_related(
        "command", "balance__lot", "balance__serial", "balance__sku__base_unit"
    ).order_by("-created_at", "-ordinal", "pk")
    site_field = "balance__site"
    serializer_class = dto.MovementDetail
    search_fields = [
        "code",
        "kind",
        "reason",
        "reference",
        "balance__lot__code",
        "balance__serial__code",
    ]


class Adjustments(APIView):
    @extend_schema(request=dto.Adjustment, responses={201: Outcome})
    def post(self, request):
        return run(
            request,
            parse(dto.Adjustment, request),
            "stock.adjustment",
            "stock_adjust",
            lambda p, d, v: p.observe(d),
        )


def transition(qs, pk, version):
    obj = get_object_or_404(qs.select_for_update(of=("self",)), pk=pk)
    check_version(obj, version)
    obj.version += 1
    return obj


class Documents(StockList):
    @extend_schema(parameters=[SITE, OpenApiParameter("branch", OpenApiTypes.UUID)])
    def list(self, request, *args, **kwargs):
        qs = self.get_queryset()
        found = self.filter_queryset(qs).values("submitted_id")
        page = self.paginate_queryset(qs.filter(position=1, submitted_id__in=found))
        by_command = {obj.submitted_id: [] for obj in page}
        for line in qs.filter(submitted_id__in=by_command.keys()).order_by("position"):
            by_command[line.submitted_id].append(line)
        for obj in page:
            obj.entries = by_command[obj.submitted_id]
        return self.get_paginated_response(self.get_serializer(page, many=True).data)

    def apply_document(self, posting, qs, pk, version, operation, data):
        first = get_object_or_404(qs.filter(position=1).select_for_update(of=("self",)), pk=pk)
        check_version(first, version)
        rows = list(
            qs.filter(submitted_id=first.submitted_id)
            .order_by("position")
            .select_for_update(of=("self",))
        )
        change_lines(posting, rows, operation, data)
        for row in rows:
            row.version += 1
            row.save()
        return rows[0]


class Counts(Documents):
    queryset = StockCount.objects.select_related(
        "submitted__actor",
        "decided__actor",
        "balance__sku__base_unit",
        "balance__sku__product",
        "balance__lot",
        "balance__serial",
    ).order_by("-created_at", "pk")
    serializer_class = dto.CountDetail
    site_field = "balance__site"
    search_fields = ["balance__sku__code", "state"]

    @extend_schema(
        request=document_schema("CountSubmission", dto.CountSheet, dto.Observation),
        responses={201: Outcome},
    )
    def create(self, request):
        return run(
            request,
            parse(
                dto.CountSheet
                if isinstance(request.data, dict) and "lines" in request.data
                else dto.Observation,
                request,
            ),
            "stock.count",
            "stock_count",
            lambda p, d, v: submit_lines(p, d),
        )

    def decide(self, request, pk):
        def change(posting, data, version):
            return self.apply_document(
                posting,
                self.queryset.filter(balance__site=posting.site),
                pk,
                version,
                self.action,
                data,
            )

        return run(
            request,
            parse(dto.StockDecision, request),
            "stock.count." + self.action,
            "stock_reconcile" if self.action == "reconcile" else "stock_count",
            change,
            pk=pk,
        )

    @extend_schema(request=dto.StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def reconcile(self, request, pk=None):
        return self.decide(request, pk)

    @extend_schema(request=dto.StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def cancel(self, request, pk=None):
        return self.decide(request, pk)


class Transfers(Documents):
    queryset = (
        Transfer.objects.select_related(
            "submitted__actor",
            "decided__actor",
            "source__sku__base_unit",
            "source__sku__product",
            "source__lot",
            "source__serial",
            "conversion__unit",
        )
        .prefetch_related("discrepancies__command__actor")
        .order_by("-created_at", "pk")
    )
    serializer_class = dto.TransferDetail
    search_fields = ["source__sku__code", "state"]

    def get_queryset(self):
        allowed = sites(self.request.user)
        selected = self.scoped()
        return self.queryset.filter(
            Q(source__site__in=selected) | Q(destination__in=selected),
            source__site__in=allowed,
            destination__in=allowed,
        )

    @extend_schema(
        request=document_schema("TransferSubmission", dto.TransferSheet, dto.TransferInput),
        responses={201: Outcome},
    )
    def create(self, request):
        data = parse(
            dto.TransferSheet
            if isinstance(request.data, dict) and "lines" in request.data
            else dto.TransferInput,
            request,
        )
        return run(
            request,
            data,
            "stock.transfer.request",
            "transfer_request",
            lambda p, d, v: submit_lines(p, d, transfer=True),
            peer=data["destination"],
        )

    def update_transfer(self, request, pk, grant):
        operation = "dispatch" if self.action == "send_stock" else self.action
        receive = operation in ("receive", "discrepancy")
        forms = {
            "approve": dto.TransferApproval,
            "receive": dto.TransferDelivery
            if isinstance(request.data, dict) and "lines" in request.data
            else dto.TransferReceipt,
            "discrepancy": dto.DiscrepancyInput,
        }
        data = parse(forms.get(operation, dto.StockDecision), request)
        scoped = self.get_queryset().filter(
            **{"destination_id" if receive else "source__site_id": data["context"]["site"]}
        )
        transfer = get_object_or_404(scoped, pk=pk)
        peer = transfer.source.site_id if receive else transfer.destination_id

        def change(posting, data, version):
            return self.apply_document(posting, scoped, pk, version, operation, data)

        return run(request, data, "stock.transfer." + operation, grant, change, pk=pk, peer=peer)

    @extend_schema(request=dto.DiscrepancyInput, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def discrepancy(self, request, pk=None):
        return self.update_transfer(request, pk, "transfer_receive")

    @extend_schema(request=dto.TransferApproval, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def approve(self, request, pk=None):
        return self.update_transfer(request, pk, "transfer_approve")

    @extend_schema(request=dto.StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def cancel(self, request, pk=None):
        return self.update_transfer(request, pk, "transfer_request")

    @extend_schema(request=dto.StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True, url_path="dispatch")
    def send_stock(self, request, pk=None):
        return self.update_transfer(request, pk, "transfer_request")

    @extend_schema(
        request=document_schema("DeliverySubmission", dto.TransferDelivery, dto.TransferReceipt),
        responses=Outcome,
        parameters=MATCH,
    )
    @action(methods=["post"], detail=True)
    def receive(self, request, pk=None):
        return self.update_transfer(request, pk, "transfer_receive")


class Reconciliation(StockList):
    queryset = Balances.queryset
    search_fields = Balances.search_fields
    serializer_class = dto.ReconciliationDetail

    @extend_schema(
        parameters=[
            SITE,
            OpenApiParameter("branch", OpenApiTypes.UUID),
            OpenApiParameter("issues", bool),
        ]
    )
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        qs = reconcile_stock(super().get_queryset())
        params = self.request.query_params
        if "issues" in params and serializers.BooleanField().run_validation(params["issues"]):
            return qs.filter(discrepancy=True)
        return qs

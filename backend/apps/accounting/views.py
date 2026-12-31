from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.filters import SearchFilter
from rest_framework.response import Response

from apps.access.policy import branches, warehouses
from apps.audit.models import AuditEvent
from apps.business.models import FiscalYear
from apps.commands.serializers import ArchiveInput, Event, Outcome
from apps.commands.services import (
    Conflict,
    authorize,
    check_version,
    execute,
    expected_version,
    lock_key,
)
from apps.commands.views import Editable

from . import serializers as dto
from .models import Account, Journal, Period
from .services import close_period, create_period, save_account, save_journal


class Accounts(Editable):
    grant = "chart"
    queryset = Account.objects.all()
    input_class = dto.AccountInput
    serializer_class = dto.AccountDetail
    order_fields = {"code": "code", "name": "name", "kind": "kind"}
    search_fields = ["code", "name"]

    def before_write(self):
        lock_key("finance:chart")

    def persist(self, obj, data):
        return save_account(obj, data), []

    def validate_archive(self, obj):
        if (
            obj.controlled
            or obj.children.filter(active=True).exists()
            or obj.journalline_set.exists()
        ):
            raise Conflict("in_use", "This account is controlled, has children or is referenced.")


class Years(generics.ListAPIView):
    queryset = FiscalYear.objects.order_by("-starts")
    serializer_class = dto.YearDetail

    def get_queryset(self):
        authorize(self.request.user, {"period_read"}, {})
        return super().get_queryset()


class FinancialAudit(generics.ListAPIView):
    serializer_class = Event
    queryset = AuditEvent.objects.filter(
        Q(command__operation__startswith="finance.")
        | Q(command__operation__startswith="pos.")
        | Q(command__operation__startswith="offline.")
    ).order_by("-created_at", "pk")

    def get_queryset(self):
        user = self.request.user
        authorize(user, {"finance_audit"}, {})
        return (
            super()
            .get_queryset()
            .filter(
                Q(command__branch=None) | Q(command__branch__in=branches(user)),
                Q(command__site__warehouse=None) | Q(command__site__warehouse__in=warehouses(user)),
            )
        )


class FinanceRecords(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    lookup_value_converter = "uuid"
    branch_scoped = False
    filter_backends = [SearchFilter]
    search_fields = []
    filters = ()

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        params = request.query_params
        if set(params) - {"search", "page", "page_size", *self.filters}:
            raise serializers.ValidationError({"filter": "Unsupported filter."})
        authorize(request.user, {self.read_grant}, {})

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        if self.branch_scoped:
            queryset = queryset.filter(branch__in=branches(self.request.user))
        for field in self.filters:
            if field not in params:
                continue
            value = params[field]
            if field in ("branch", "period", "year"):
                value = serializers.UUIDField().run_validation(value)
            if field == "branch" and not branches(self.request.user).filter(pk=value).exists():
                raise PermissionDenied()
            queryset = queryset.filter(**{field: value})
        return queryset

    def get_serializer_class(self):
        if self.action in ("create", "update"):
            return self.input_class
        return super().get_serializer_class()

    def retrieve(self, request, pk=None):
        obj = self.get_object()
        return Response(self.get_serializer(obj).data, headers={"ETag": f'"{obj.version}"'})

    def write(self, request, pk=None, closing=False):
        form = (ArchiveInput if closing else self.input_class)(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        context = data.get("context", {})
        version = data["version"] if closing else expected_version(request) if pk else None
        operation = self.basename + (".closed" if closing else ".updated" if pk else ".created")
        required = {self.read_grant, self.write_grant} | self.extra_grants

        def apply(values):
            branch = None
            if context:
                branch = (
                    branches(request.user)
                    .select_related("registration")
                    .filter(pk=context["branch"])
                    .first()
                )
                if not branch:
                    raise PermissionDenied()
            obj = None
            if pk:
                obj = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
                if self.branch_scoped and obj.branch_id != branch.pk:
                    raise PermissionDenied()
                check_version(obj, version)
                obj.version += 1
            if closing:
                saved = close_period(obj, request.user, values["reason"])
            else:
                saved = self.persist(obj, values, branch)
            return saved, [(operation, saved)]

        return execute(
            request, operation, required, data, apply, target=pk, version=version, created=not pk
        )

    extra_grants = frozenset()

    @extend_schema(responses={201: Outcome})
    def create(self, request):
        return self.write(request)


class Replaceable(FinanceRecords):
    @extend_schema(
        responses=Outcome,
        parameters=[OpenApiParameter("If-Match", str, location="header", required=True)],
    )
    def update(self, request, pk=None):
        return self.write(request, pk)


class Periods(FinanceRecords):
    queryset = Period.objects.all()
    input_class = dto.PeriodInput
    serializer_class = dto.PeriodDetail
    read_grant = "period_read"
    write_grant = "period_write"
    filters = ("year", "state")

    @extend_schema(parameters=[OpenApiParameter("year", str), OpenApiParameter("state", str)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def persist(self, obj, values, branch):
        return create_period(values)

    @extend_schema(request=ArchiveInput, responses=Outcome)
    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        return self.write(request, pk, closing=True)


class Journals(Replaceable):
    queryset = (
        Journal.objects.filter(state="draft").select_related("period").prefetch_related("lines")
    )
    serializer_class = dto.JournalDetail
    input_class = dto.JournalInput
    read_grant = "journal_read"
    write_grant = "journal_write"
    extra_grants = {"period_read", "chart_read"}
    branch_scoped = True
    filters = ("branch", "period")
    search_fields = ["reference", "description"]

    @extend_schema(parameters=[OpenApiParameter("branch", str), OpenApiParameter("period", str)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def persist(self, obj, values, branch):
        return save_journal(obj, values, self.request.user, branch)

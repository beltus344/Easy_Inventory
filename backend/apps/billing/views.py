from django.db.models import Q
from drf_spectacular.utils import OpenApiParameter, extend_schema

from apps.access.policy import branches
from apps.accounting.views import FinanceRecords, Replaceable
from apps.business.models import DocumentPolicy, NumberSeries
from apps.commands.services import authorize, lock_key

from . import serializers as dto
from .models import Document
from .services import create_series, save_document, save_layout


class Documents(Replaceable):
    queryset = (
        Document.objects.filter(state="draft")
        .select_related("party__customer", "party__supplier")
        .prefetch_related("lines")
    )
    serializer_class = dto.DocumentDetail
    input_class = dto.DocumentInput
    read_grant = "document_read"
    write_grant = "document_write"
    extra_grants = {"period_read", "catalog_read", "customer_read", "supplier_read"}
    branch_scoped = True
    filters = ("branch", "year", "kind")
    search_fields = ["reference", "party__name"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        authorize(request.user, self.extra_grants, {})

    @extend_schema(
        parameters=[
            OpenApiParameter("branch", str),
            OpenApiParameter("year", str),
            OpenApiParameter("kind", str),
        ]
    )
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def persist(self, obj, values, branch):
        return save_document(obj, values, self.request.user, branch)


class Layouts(Replaceable):
    queryset = DocumentPolicy.objects.all()
    serializer_class = dto.LayoutDetail
    input_class = dto.LayoutInput
    read_grant = write_grant = "document_settings"
    search_fields = ["kind"]

    def persist(self, obj, values, branch):
        lock_key("finance:layout")
        return save_layout(obj, values)


class Series(FinanceRecords):
    queryset = NumberSeries.objects.all()
    serializer_class = dto.SeriesDetail
    input_class = dto.SeriesInput
    read_grant = write_grant = "series_manage"
    search_fields = ["prefix", "kind"]

    def get_queryset(self):
        registrations = branches(self.request.user).values("registration_id")
        return (
            super().get_queryset().filter(Q(registration=None) | Q(registration__in=registrations))
        )

    def persist(self, obj, values, branch):
        return create_series(values, branch)

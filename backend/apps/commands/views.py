from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.access.policy import branches, warehouses
from apps.audit.models import AuditEvent

from .models import Command
from .serializers import ArchiveInput, CommandStatus, Event, Outcome, Scope
from .services import Conflict, authorize, check_version, execute, expected_version, reauthorize


class StatusView(APIView):
    @extend_schema(responses=CommandStatus)
    def get(self, request, id):
        authorize(request.user, {"command_read"}, {})
        command = get_object_or_404(Command, pk=id, actor=request.user)
        reauthorize(request.user, command)
        return Response(CommandStatus(command).data)


class AuditView(generics.ListAPIView):
    serializer_class = Event

    def get_queryset(self):
        authorize(self.request.user, {"master_audit"}, {})
        user = self.request.user
        return (
            AuditEvent.objects.filter(
                Q(command__isnull=False) | Q(action="products.exported"),
                Q(command__branch=None) | Q(command__branch__in=branches(user)),
                Q(command__site__warehouse=None) | Q(command__site__warehouse__in=warehouses(user)),
            )
            .exclude(command__operation__startswith="pos.")
            .exclude(command__operation__startswith="offline.")
            .exclude(command__operation__startswith="finance.")
            .exclude(command__operation__startswith="stock.")
            .exclude(command__operation__startswith="purchase.")
            .order_by("-created_at", "pk")
        )


class Directory(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    lookup_value_converter = "uuid"
    grant = "catalog"
    order_fields = {"name": "name"}
    search_fields = ["name"]
    filter_backends = [SearchFilter]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        scope = {
            k: request.query_params[k]
            for k in ("branch", "site", "terminal")
            if k in request.query_params
        }
        if "warehouse" in request.query_params or (scope and request.method not in ["GET", "HEAD"]):
            raise PermissionDenied()
        if scope:
            form = Scope(data=scope)
            form.is_valid(raise_exception=True)
            scope = form.validated_data
        self.grants = authorize(request.user, {self.grant + "_read"}, scope)

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "grants": getattr(self, "grants", set())}

    def filter_queryset(self, queryset):
        if self.action != "list":
            return queryset
        query = self.request.query_params
        queryset = super().filter_queryset(queryset)
        status = query.get("status", "active").lower()
        if status not in ("active", "archived", "all"):
            raise serializers.ValidationError({"status": "Use active, archived or all."})
        if status != "all":
            queryset = queryset.filter(active=status == "active")
        sort = query.get("sort", next(iter(self.order_fields)))
        key = sort.removeprefix("-")
        if key not in self.order_fields:
            raise serializers.ValidationError({"sort": "Unsupported sort column."})
        return queryset.order_by(
            ("-" if sort.startswith("-") else "") + self.order_fields[key], "pk"
        )

    @extend_schema(parameters=[OpenApiParameter("status", str), OpenApiParameter("sort", str)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        return Response(self.get_serializer(obj).data, headers={"ETag": f'"{obj.version}"'})


class Editable(Directory):
    def get_serializer_class(self):
        if self.action in ("create", "partial_update"):
            return self.input_class
        return super().get_serializer_class()

    def required(self, values, creating, archive):
        suffix = "archive" if archive and self.grant == "catalog" else "write"
        return {self.grant + "_read", self.grant + "_" + suffix}

    def before_write(self):
        pass

    def validate_archive(self, obj):
        pass

    def write(self, request, pk=None, archive=False):
        form = (
            ArchiveInput(data=request.data)
            if archive
            else self.input_class(data=request.data, partial=pk is not None)
        )
        form.is_valid(raise_exception=True)
        values = form.validated_data
        version = values["version"] if archive else expected_version(request) if pk else None
        operation = (
            self.basename + "." + ("archived" if archive else "updated" if pk else "created")
        )
        required = self.required(values, pk is None, archive)

        def apply(data):
            self.before_write()
            obj = None
            if pk:
                obj = get_object_or_404(self.get_queryset().select_for_update(of=("self",)), pk=pk)
                check_version(obj, version)
                if not obj.active:
                    raise Conflict("archived", "This record is archived.")
                obj.version += 1
            if archive:
                self.validate_archive(obj)
                obj.active = False
                obj.save()
                events = []
            else:
                obj, events = self.persist(obj, data)
            return obj, [(operation, obj), *events]

        return execute(
            request,
            operation,
            required,
            values,
            apply,
            target=pk,
            version=version,
            created=pk is None,
        )

    @extend_schema(responses={201: Outcome})
    def create(self, request):
        return self.write(request)

    @extend_schema(
        responses=Outcome,
        parameters=[OpenApiParameter("If-Match", str, location="header", required=True)],
    )
    def partial_update(self, request, pk=None):
        return self.write(request, pk)

    @extend_schema(request=ArchiveInput, responses=Outcome)
    @action(methods=["post"], detail=True)
    def archive(self, request, pk=None):
        return self.write(request, pk, True)

from uuid import UUID

from django.db.models import OuterRef, Subquery
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.access.policy import branches, require, warehouses
from apps.accounts.serializers import Ok
from apps.accounts.views import PublicEndpoint, limit

from . import setup
from .models import Installation, Site
from .serializers import BranchInfo, Claim, Setup, Status, WarehouseInfo


class InstallationStatus(PublicEndpoint):
    @extend_schema(responses=Status)
    def get(self, request):
        business = Installation.objects.first()
        return Response(
            {
                "complete": bool(business and business.completed_at),
                "claimed": setup.owns_claim(business, request),
            }
        )


class ClaimInstallation(PublicEndpoint):
    @extend_schema(request=Claim, responses=Ok)
    def post(self, request):
        form = Claim(data=request.data)
        form.is_valid(raise_exception=True)
        limit(request, "claim", request.META.get("REMOTE_ADDR", ""))
        setup.claim(request, form.validated_data["token"])
        return Response({"ok": True})


class CompleteInstallation(PublicEndpoint):
    @extend_schema(request=Setup, responses=Ok)
    def post(self, request):
        if not setup.owns_claim(Installation.objects.first(), request):
            raise PermissionDenied("Installer access required.")
        form = Setup(data=request.data)
        form.is_valid(raise_exception=True)
        setup.complete(request, form.validated_data)
        request.session.flush()
        return Response({"ok": True})


class Branches(generics.ListAPIView):
    serializer_class = BranchInfo

    def get_queryset(self):
        require(self.request.user, "select_location")
        shops = Site.objects.filter(branch_id=OuterRef("pk"), active=True, warehouse=None)
        return (
            branches(self.request.user)
            .annotate(shop=Subquery(shops.values("id")[:1]))
            .order_by("code")
        )


@extend_schema(parameters=[OpenApiParameter("branch", UUID)])
class Warehouses(generics.ListAPIView):
    serializer_class = WarehouseInfo

    def get_queryset(self):
        require(self.request.user, "select_location")
        qs = warehouses(self.request.user).select_related("site").order_by("code")
        if "branch" in self.request.query_params:
            try:
                branch = serializers.UUIDField().run_validation(self.request.query_params["branch"])
            except serializers.ValidationError as exc:
                raise serializers.ValidationError({"branch": exc.detail}) from exc
            qs = qs.filter(branch_id=branch)
        return qs

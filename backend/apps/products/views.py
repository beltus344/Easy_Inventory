from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import generics, serializers
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.access.policy import require
from apps.audit.models import record
from apps.commands.serializers import Outcome
from apps.commands.services import (
    Conflict,
    authorize,
    check_version,
    execute,
    expected_version,
    lock_key,
)
from apps.commands.views import Editable

from . import csv_io
from . import serializers as dto
from .models import (
    SKU,
    Barcode,
    Brand,
    Category,
    Price,
    PriceList,
    TaxClass,
    TaxRate,
    Unit,
    UnitConversion,
)
from .services import active, articles, save_article, unit_by_code


class CatalogDirectory(Editable):
    def before_write(self):
        # Parent changes, deactivation and reference assignment share this guard.
        lock_key("catalog:references")

    def persist(self, obj, data):
        instance = obj or self.queryset.model()
        for key, value in data.items():
            setattr(instance, key, value)
        instance.save()
        return instance, []

    def validate_archive(self, obj):
        if self.in_use(obj):
            raise Conflict("in_use", "Detach active references before archiving.")


class Categories(CatalogDirectory):
    queryset = Category.objects.all()
    serializer_class = dto.CategoryDetail
    input_class = dto.CategoryInput

    def persist(self, obj, data):
        parent = data.get("parent", obj.parent_id if obj else None)
        if data.pop("kind", "Subcategory" if parent else "Category") != (
            "Subcategory" if parent else "Category"
        ):
            raise serializers.ValidationError({"parent": "Choose a parent for a subcategory only."})
        data["parent"] = active(Category, parent)
        seen = {obj.pk} if obj else set()
        ancestor = data["parent"]
        while ancestor:
            if ancestor.pk in seen or not ancestor.active:
                raise serializers.ValidationError(
                    {"parent": "Select an active parent outside this branch."}
                )
            seen.add(ancestor.pk)
            ancestor = ancestor.parent
        return super().persist(obj, data)

    def in_use(self, obj):
        return (
            obj.children.filter(active=True).exists()
            or SKU.objects.filter(product__category=obj, active=True).exists()
        )


class Brands(CatalogDirectory):
    queryset = Brand.objects.all()
    serializer_class = dto.BrandDetail
    input_class = dto.BrandInput

    def in_use(self, obj):
        return SKU.objects.filter(product__brand=obj, active=True).exists()


class Units(CatalogDirectory):
    queryset = Unit.objects.all()
    serializer_class = dto.UnitDetail
    input_class = dto.UnitInput
    search_fields = ["code", "dimension"]
    order_fields = {"code": "code", "dimension": "dimension"}

    def in_use(self, obj):
        return obj.sku_set.exists() or obj.unitconversion_set.exists()

    def persist(self, obj, data):
        if "code" in data:
            data["code"] = data["code"].lower()
        if obj and self.in_use(obj) and any(getattr(obj, k) != v for k, v in data.items()):
            raise Conflict("in_use", "A referenced unit cannot change meaning.")
        if (
            data.get("dimension", getattr(obj, "dimension", None)) == "count"
            and data.get("scale", getattr(obj, "scale", None)) != 0
        ):
            raise serializers.ValidationError({"scale": "Whole items require scale zero."})
        return super().persist(obj, data)


class Taxes(CatalogDirectory):
    queryset = TaxClass.objects.all()
    serializer_class = dto.TaxDetail
    input_class = dto.TaxInput
    search_fields = ["code", "description"]
    order_fields = {"code": "code", "system": "system"}

    def in_use(self, obj):
        return obj.sku_set.exists() or obj.taxrate_set.exists()

    def persist(self, obj, data):
        if (
            obj
            and self.in_use(obj)
            and any(getattr(obj, k) != data.get(k, getattr(obj, k)) for k in ("code", "system"))
        ):
            raise Conflict("in_use", "Create a new classification to change a referenced code.")
        return super().persist(obj, data)


def uuid_value(value):
    return serializers.UUIDField().run_validation(value)


class Products(Editable):
    queryset = articles()
    input_class = dto.ProductInput
    serializer_class = dto.ProductDetail
    search_fields = ["product__name", "code", "variant", "barcodes__value", "product__brand__name"]
    order_fields = {"name": "product__name", "sku": "code", "updated": "updated_at"}

    def required(self, values, creating, archive):
        required = super().required(values, creating, archive)
        if (
            set(values) & set(dto.PRICE_KEYS.values())
            or "gst" in values
            or "nonTaxable" in values
            or "taxMode" in values
            or "taxClass" in values
        ):
            required.add("price_write")
        return required

    def before_write(self):
        lock_key("catalog:references")

    def persist(self, obj, data):
        return save_article(obj, data)

    def validate_archive(self, obj):
        from apps.inventory.services import ensure_retirable

        ensure_retirable(obj)
        if not obj.variant and obj.product.skus.filter(active=True).exclude(pk=obj.pk).exists():
            raise Conflict("in_use", "Archive active variants first.")

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action not in ("list", "export"):
            return qs
        params = self.request.query_params
        if "barcode" in params:
            qs = qs.filter(barcodes__value=params["barcode"], barcodes__active=True)
        for key in ("category", "brand"):
            if key in params:
                qs = qs.filter(**{"product__" + key: uuid_value(params[key])})
        if "parent" in params:
            qs = qs.filter(parent_id=uuid_value(params["parent"]))
        if params.get("defaults") == "true":
            qs = qs.filter(variant="")
        return qs

    @extend_schema(
        parameters=[
            OpenApiParameter(k, str)
            for k in ("barcode", "category", "brand", "parent", "defaults", "sort", "status")
        ]
    )
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    @extend_schema(request=dto.PreviewInput, responses=dto.PreviewResult)
    @action(detail=False, methods=["post"], url_path="import-preview")
    def preview(self, request):
        require(request.user, "catalog_import")
        form = dto.PreviewInput(data=request.data)
        form.is_valid(raise_exception=True)
        rows = csv_io.preview(form.validated_data["csv"])
        return Response({"rows": [{k: v for k, v in row.items() if k != "values"} for row in rows]})

    @extend_schema(request=dto.ImportInput, responses={201: Outcome})
    @action(detail=False, methods=["post"], url_path="import")
    def import_csv(self, request):
        form = dto.ImportInput(data=request.data)
        form.is_valid(raise_exception=True)

        def apply(data):
            self.before_write()
            rows = csv_io.preview(data["csv"])
            errors = {str(r["row"]): r["error"] for r in rows if r["error"]}
            if errors:
                raise serializers.ValidationError(errors)
            events = []
            for row in rows:
                sku, changes = save_article(None, row["values"])
                events.extend([("products.created", sku), *changes])
            return sku, events

        return execute(
            request,
            "products.import",
            {"catalog_read", "catalog_write", "catalog_import", "price_write"},
            form.validated_data,
            apply,
            created=True,
        )

    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR})
    @action(detail=False, methods=["get"])
    def export(self, request):
        require(request.user, "catalog_export")
        rows = list(self.get_queryset().filter(active=True).order_by("pk")[:1001])
        if len(rows) > 1000:
            raise serializers.ValidationError(
                {"export": "Limit exports to 1,000 active SKUs. Filter by category or brand."}
            )
        record(request, "products.exported")
        return HttpResponse(
            csv_io.export_catalog(rows, self.grants), content_type="text/csv; charset=utf-8"
        )


class CatalogList(generics.ListAPIView):
    @extend_schema(parameters=[OpenApiParameter("sku", OpenApiTypes.UUID)])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        self.grants = authorize(self.request.user, {"catalog_read"}, {})
        params = self.request.query_params
        if set(params) - {"sku", "page", "page_size", "value", "search"}:
            raise serializers.ValidationError({"filter": "Unsupported filter."})
        qs = super().get_queryset()
        if "sku" in params:
            qs = qs.filter(sku_id=uuid_value(params["sku"]))
        return qs

    def revise(self, request, form, operation, required, change):
        form.is_valid(raise_exception=True)
        version = expected_version(request)

        def apply(data):
            lock_key("catalog:references")
            sku = get_object_or_404(
                articles().select_for_update(of=("self",)), pk=data["sku"], active=True
            )
            check_version(sku, version)
            sku.version += 1
            article, events = save_article(sku, change(sku, data))
            return article, [(operation, article), *events]

        return execute(request, operation, required, form.validated_data, apply, version=version)


class Scans(CatalogList):
    @extend_schema(
        parameters=[OpenApiParameter("value", str), OpenApiParameter("sku", OpenApiTypes.UUID)]
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    serializer_class = dto.ScanDetail
    queryset = Barcode.objects.filter(active=True, sku__active=True).order_by("value")

    def get_queryset(self):
        qs = super().get_queryset()
        value = self.request.query_params.get("value")
        return qs.filter(value=value) if value is not None else qs

    @extend_schema(
        request=dto.ScanInput,
        responses=Outcome,
        parameters=[OpenApiParameter("If-Match", str, location="header", required=True)],
    )
    def post(self, request):
        def append(sku, data):
            codes = list(
                sku.barcodes.filter(active=True)
                .order_by("-primary_code", "created_at", "pk")
                .values_list("value", flat=True)
            )
            if len(codes) >= 20 or data["value"] in codes:
                raise Conflict("duplicate_barcode", "Use a distinct code within the 20-code limit.")
            return {"barcodes": [*codes, data["value"]]}

        return self.revise(
            request,
            dto.ScanInput(data=request.data),
            "barcode.added",
            {"catalog_read", "catalog_write"},
            append,
        )


class Prices(CatalogList):
    serializer_class = dto.PriceDetail
    queryset = Price.objects.select_related("price_list").order_by("-starts", "pk")

    def get_queryset(self):
        qs = super().get_queryset()
        return qs if "cost_read" in self.grants else qs.exclude(price_list__purpose="reference")

    @extend_schema(
        request=dto.PriceInput,
        responses=Outcome,
        parameters=[OpenApiParameter("If-Match", str, location="header", required=True)],
    )
    def post(self, request):
        def change(sku, data):
            return {dto.PRICE_KEYS[data["list"]]: data["amount"], "reason": data["reason"]}

        return self.revise(
            request,
            dto.PriceInput(data=request.data),
            "prices.revised",
            {"catalog_read", "catalog_write", "price_write"},
            change,
        )


class Rates(CatalogList):
    serializer_class = dto.RateDetail
    queryset = TaxRate.objects.order_by("-starts", "pk")


class PriceLists(generics.ListAPIView):
    serializer_class = dto.ListDetail

    def get_queryset(self):
        grants = authorize(self.request.user, {"catalog_read"}, {})
        qs = PriceList.objects.filter(active=True).order_by("code")
        return qs if "cost_read" in grants else qs.exclude(purpose="reference")


class Conversions(CatalogList):
    serializer_class = dto.ConversionDetail
    queryset = UnitConversion.objects.select_related("unit").order_by("-valid_from", "pk")

    @extend_schema(
        request=dto.ConversionInput,
        responses={201: Outcome},
        parameters=[OpenApiParameter("If-Match", str, location="header", required=True)],
    )
    def post(self, request):
        form = dto.ConversionInput(data=request.data)
        form.is_valid(raise_exception=True)
        version = expected_version(request)

        def apply(data):
            lock_key("catalog:references")
            sku = get_object_or_404(SKU.objects.select_for_update(), pk=data["sku"], active=True)
            check_version(sku, version)
            unit = unit_by_code(data["unit"])
            if unit == sku.base_unit or unit.dimension != sku.base_unit.dimension:
                raise serializers.ValidationError(
                    {"unit": "Use another unit of the same dimension."}
                )
            # Only direct edges to a stable base unit are valid, so no cycle is representable.
            if (data["numerator"] * 10**sku.base_unit.scale) % (
                data["denominator"] * 10**unit.scale
            ):
                raise serializers.ValidationError(
                    {"denominator": "A smallest unit would lose precision."}
                )
            now = timezone.now()
            sku.conversions.filter(unit=unit, valid_to=None).update(valid_to=now)
            conversion = UnitConversion.objects.create(
                sku=sku,
                unit=unit,
                numerator=data["numerator"],
                denominator=data["denominator"],
                valid_from=now,
            )
            sku.version += 1
            sku.save()
            return sku, [("conversion.changed", conversion)]

        return execute(
            request,
            "conversion.changed",
            {"catalog_read", "catalog_write"},
            form.validated_data,
            apply,
            version=version,
            created=True,
        )

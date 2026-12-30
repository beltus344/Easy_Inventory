from django.db.models import Prefetch
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import action

from apps.commands.serializers import Outcome
from apps.inventory.serializers import StockDecision
from apps.inventory.views import MATCH, StockList, parse, run, transition

from . import serializers as dto
from .models import InvoiceMatch, PurchaseOrder, PurchaseReturn, Receipt, ReceiptLine, ReturnLine
from .serializers import DeliveryInput, OrderDetail, OrderInput, ReceiptDetail
from .services import approve_return, compare_invoice, receive, request_return, submit

READ = {"purchase_read", "supplier_read", "cost_read"}


class Orders(StockList):
    required = READ
    queryset = (
        PurchaseOrder.objects.select_related("submitted__actor", "decided__actor")
        .prefetch_related("lines__sku")
        .order_by("-created_at", "pk")
    )
    serializer_class = OrderDetail
    search_fields = ["reference", "supplier_name", "lines__code", "state"]

    @extend_schema(request=OrderInput, responses={201: Outcome})
    def create(self, request):
        return run(
            request,
            parse(OrderInput, request),
            "purchase.submit",
            "purchase_submit",
            lambda p, d, v: submit(p, d),
        )

    def decide(self, request, pk, grant):
        def change(posting, data, version):
            order = transition(PurchaseOrder.objects.filter(site=posting.site), pk, version)
            if self.action == "receive":
                receive(posting, order, data)
            elif self.action == "approve":
                posting.decide(order, "approved")
            else:
                posting.cancel(order)
            order.save()
            return order

        form = DeliveryInput if self.action == "receive" else StockDecision
        return run(request, parse(form, request), "purchase." + self.action, grant, change, pk=pk)

    @extend_schema(request=StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def approve(self, request, pk=None):
        return self.decide(request, pk, "purchase_approve")

    @extend_schema(request=StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def cancel(self, request, pk=None):
        return self.decide(request, pk, "purchase_submit")

    @extend_schema(request=DeliveryInput, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def receive(self, request, pk=None):
        return self.decide(request, pk, "purchase_receive")


class Receipts(StockList):
    required = READ
    site_field = "order__site"
    queryset = (
        Receipt.objects.select_related("order")
        .prefetch_related(
            Prefetch(
                "lines",
                queryset=ReceiptLine.objects.select_related(
                    "movement__balance__lot", "movement__balance__serial", "line"
                ).prefetch_related("returns__request"),
            )
        )
        .order_by("-created_at", "pk")
    )
    serializer_class = ReceiptDetail
    search_fields = ["reference", "order__reference", "order__supplier_name"]


class Returns(StockList):
    required = READ
    site_field = "receipt__order__site"
    serializer_class = dto.ReturnDetail
    search_fields = [
        "reference",
        "receipt__reference",
        "receipt__order__reference",
        "receipt__order__supplier_name",
        "state",
    ]
    queryset = (
        PurchaseReturn.objects.select_related(
            "submitted__actor", "decided__actor", "receipt__order"
        )
        .prefetch_related(
            Prefetch(
                "lines",
                queryset=ReturnLine.objects.select_related(
                    "original__line", "source__lot", "source__serial"
                ),
            )
        )
        .order_by("-created_at", "pk")
    )

    @extend_schema(request=dto.ReturnInput, responses={201: Outcome})
    def create(self, request):
        return run(
            request,
            parse(dto.ReturnInput, request),
            "purchase.return.request",
            "purchase_submit",
            lambda p, d, v: request_return(p, d),
            extra={"stock_adjust"},
        )

    def decide(self, request, pk):
        def change(posting, data, version):
            obj = transition(
                PurchaseReturn.objects.filter(receipt__order__site=posting.site), pk, version
            )
            if self.action == "approve":
                approve_return(posting, obj)
            else:
                posting.cancel(obj)
            obj.save()
            return obj

        grant = "purchase_approve" if self.action == "approve" else "purchase_submit"
        return run(
            request,
            parse(StockDecision, request),
            "purchase.return." + self.action,
            grant,
            change,
            pk=pk,
            extra={"stock_adjust"},
        )

    @extend_schema(request=StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def approve(self, request, pk=None):
        return self.decide(request, pk)

    @extend_schema(request=StockDecision, responses=Outcome, parameters=MATCH)
    @action(methods=["post"], detail=True)
    def cancel(self, request, pk=None):
        return self.decide(request, pk)


class Matches(StockList):
    required = READ | {"document_read"}
    site_field = "receipt__order__site"
    serializer_class = dto.MatchDetail
    search_fields = ["reference", "receipt__reference", "receipt__order__reference"]
    queryset = InvoiceMatch.objects.select_related("draft", "receipt__order").order_by(
        "-created_at", "pk"
    )

    @extend_schema(request=dto.MatchInput, responses={201: Outcome})
    def create(self, request):
        return run(
            request,
            parse(dto.MatchInput, request),
            "purchase.match",
            "document_write",
            lambda p, d, v: compare_invoice(p, d),
            extra={"document_read"},
        )

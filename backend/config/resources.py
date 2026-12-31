from django.urls import path
from rest_framework.routers import SimpleRouter

from apps.accounting.views import Accounts, FinancialAudit, Journals, Periods, Years
from apps.billing.views import Documents, Layouts, Series
from apps.commands.views import AuditView, StatusView
from apps.customers.views import Customers
from apps.inventory import views as stock
from apps.pos import views as register
from apps.pos.sync import Offline, Synchronization
from apps.products import views
from apps.purchases.views import Matches, Orders, Receipts, Returns
from apps.suppliers.views import Suppliers

router = SimpleRouter(use_regex_path=False)
router.register("products", views.Products, basename="products")
router.register("categories", views.Categories, basename="categories")
router.register("catalog/brands", views.Brands, basename="brands")
router.register("catalog/units", views.Units, basename="units")
router.register("catalog/tax-classes", views.Taxes, basename="tax-classes")
router.register("customers", Customers, basename="customers")
router.register("suppliers", Suppliers, basename="suppliers")

router.register("accounting/accounts", Accounts, basename="finance.account")
router.register("accounting/periods", Periods, basename="finance.period")
router.register("accounting/journal-drafts", Journals, basename="finance.journal")
router.register("billing/drafts", Documents, basename="finance.document")
router.register("billing/settings", Layouts, basename="finance.layout")
router.register("billing/series", Series, basename="finance.series")

router.register("inventory/sites", stock.Sites, basename="stock.sites")
router.register("inventory/balances", stock.Balances, basename="stock.balances")
router.register("inventory/movements", stock.Movements, basename="stock.movements")
router.register("inventory/reconciliation", stock.Reconciliation, basename="stock.reconciliation")
router.register("inventory/counts", stock.Counts, basename="stock.counts")
router.register("inventory/transfers", stock.Transfers, basename="stock.transfers")
router.register("purchases", Orders, basename="purchase.orders")
router.register("purchases/receipts", Receipts, basename="purchase.receipts")
router.register("purchases/returns", Returns, basename="purchase.returns")
router.register("purchases/matches", Matches, basename="purchase.matches")

router.register("sync", Synchronization, basename="pos.sync")
router.register("offline", Offline, basename="pos.offline")
router.register("pos/terminals", register.Terminals, basename="pos.terminals")
router.register("pos/products", register.Products, basename="pos.products")
router.register("pos/carts", register.Carts, basename="pos.carts")
router.register("pos", register.RegisterSale, basename="pos.registersale")
router.register("shifts", register.Shifts, basename="pos.shifts")
router.register("shifts/adjustments", register.Adjustments, basename="pos.adjustments")
router.register("sales", register.Sales, basename="pos.sales")
router.register("payments", register.Payments, basename="pos.payments")
router.register("returns", register.Returns, basename="pos.returns")
router.register("refunds", register.Refunds, basename="pos.refunds")

urlpatterns = [
    path("inventory/adjustments/", stock.Adjustments.as_view()),
    path("accounting/years/", Years.as_view()),
    path("accounting/audit/", FinancialAudit.as_view()),
    *router.urls,
    path("catalog/conversions/", views.Conversions.as_view()),
    path("catalog/barcodes/", views.Scans.as_view()),
    path("catalog/prices/", views.Prices.as_view()),
    path("catalog/price-lists/", views.PriceLists.as_view()),
    path("catalog/tax-rates/", views.Rates.as_view()),
    path("commands/<uuid:id>/", StatusView.as_view()),
    path("audit/", AuditView.as_view()),
]

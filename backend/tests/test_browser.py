import os
import subprocess
import sys
from pathlib import Path

from apps.accounts.models import User
from apps.business.setup import issue_activation


def test_connected_workflow(live_server):
    assert live_server.url.startswith("http://127.0.0.1:")
    frontend = Path(__file__).resolve().parents[2] / "frontend"
    # Only send the disposable test activation code over stdin. Don't forward Django secrets to Vite.
    environment = {
        key: os.environ[key]
        for key in ("PATH", "HOME", "TMPDIR", "PW_CHANNEL", "USER", "LANG")
        if key in os.environ
    }
    subprocess.run(
        ["node", "scripts/check-foundation.mjs", live_server.url],
        cwd=frontend,
        env=environment,
        check=True,
        text=True,
        input=issue_activation(),
        timeout=150,
    )
    assert User.objects.get(email="owner@example.invalid").groups.get().name == "Business Owner"
    # A new Django process must recover the edits without the browser or live server cache.
    subprocess.run(
        [
            sys.executable,
            "manage.py",
            "shell",
            "-c",
            """
from apps.accounting.models import Journal
from apps.billing.models import Document
from apps.products.models import SKU, Price, UnitConversion
from apps.customers.models import Customer
from apps.suppliers.models import Supplier
assert Journal.objects.get(reference="J-TEST",state="draft").lines.count()==2
assert Document.objects.get(reference="Q-REVISED",state="draft").number==""
assert SKU.objects.filter(code="BROWN",tax_class__code="0012").exists()
assert SKU.objects.filter(code="SMALL",variant="Small").exists()
assert UnitConversion.objects.get().numerator==12
assert Price.objects.filter(sku__code="BROWN",amount=4550,ends=None).exists()
assert not Customer.objects.get(party__name="Updated customer").active
assert not Supplier.objects.get(party__name="Updated supplier").active
from apps.inventory.models import Balance, StockCount, Transfer
from apps.purchases.models import PurchaseOrder,Receipt
from apps.purchases.models import InvoiceMatch,PurchaseReturn
assert Transfer.objects.count()==Transfer.objects.filter(state="received").count()==2
assert StockCount.objects.count()==StockCount.objects.filter(state="reconciled").count()==2
assert StockCount.objects.filter(note="Shelf audit").exists()
assert Balance.objects.get(site__warehouse=None,condition="sellable",sku__code="BROWN").quantity==5
assert Balance.objects.get(site__warehouse__isnull=False,condition="sellable",sku__code="BROWN").quantity==3
assert Balance.objects.get(site__warehouse=None,condition="sellable",sku__code="SMALL").quantity==3
assert Balance.objects.get(site__warehouse__isnull=False,condition="sellable",sku__code="SMALL").quantity==1
assert PurchaseOrder.objects.get().lines.get(code="BROWN").unit_paise==705
assert PurchaseReturn.objects.get().state=="returned"
assert InvoiceMatch.objects.get().matched
assert Receipt.objects.count()==2
from apps.sales.models import Sale,SaleReturn
from apps.pos.models import Shift,CheckoutAttempt
from apps.payments.models import Refund,RefundObligation,Payment
assert Sale.objects.count()==SaleReturn.objects.count()==Payment.objects.count()==2
assert Sale.objects.get(status="paid").document.snapshot.body["total"]=="2750"
assert SaleReturn.objects.get(sale__status="paid").state=="refunded" and Refund.objects.get().amount==2750
assert Shift.objects.count()==Shift.objects.filter(state="closed",expected=10000,counted=10000).count()==2
assert CheckoutAttempt.objects.filter(outcome="saved",resolution__isnull=False).count()==2
entry=RefundObligation.objects.get(state="approved")
assert entry.handover.actor_id!=entry.request.shift.operator_id
assert entry.original.method=="UPI" and entry.original.status=="unverified"
assert entry.amount==2750 and entry.request.state=="unsettled" and entry.settlement_id is None
""",
        ],
        cwd=frontend.parent / "backend",
        env={**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings.testing"},
        check=True,
    )

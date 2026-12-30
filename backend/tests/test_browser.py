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
        timeout=90,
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
""",
        ],
        cwd=frontend.parent / "backend",
        env={**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings.testing"},
        check=True,
    )

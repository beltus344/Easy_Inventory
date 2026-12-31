from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier
from uuid import uuid4

import pytest
from conftest import Browser
from django.contrib.auth.models import Group
from django.db import connection, connections
from django.test.utils import CaptureQueriesContext

from apps.access.models import BranchAccess
from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.business.models import Branch, Site, Terminal
from apps.commands.models import Command
from apps.products.csv_io import HEADER
from apps.products.models import SKU, Barcode, Price, Product, TaxRate, UnitConversion


def write(browser, path, values, key=None, version=None):
    key = str(key or uuid4())
    method = (
        browser.patch
        if version is not None
        and path not in {"catalog/conversions", "catalog/prices", "catalog/barcodes"}
        else browser.post
    )
    headers = {"HTTP_X_CSRFTOKEN": browser.cookies["csrftoken"].value, "HTTP_IDEMPOTENCY_KEY": key}
    if version is not None:
        headers["HTTP_IF_MATCH"] = str(version)
    return method("/api/v2/" + path + "/", {"commandId": key, **values}, format="json", **headers)


def read(browser, path, params=None):
    response = browser.get("/api/v2/" + path + "/", params or {})
    assert response.status_code == 200
    return response.json()


def create(browser, path, values):
    response = write(browser, path, values)
    assert response.status_code == 201, response.json()
    return response.json()["resourceId"]


ARTICLE = {
    "name": "Rice",
    "sku": "RICE-1",
    "unit": "kg",
    "price": "1055",
    "cost": "700",
    "mrp": "1270",
    "wholesale": "900",
    "gst": "5",
    "weighted": True,
    "min": "1.125",
    "reorder": "2.125",
    "packSize": "0.250",
    "barcodes": ["00001230", "A-01"],
}


def test_product_history_and_archive(browser, owner):
    brand = create(browser, "catalog/brands", {"name": "Mill"})
    tax = create(browser, "catalog/tax-classes", {"system": "HSN", "code": "0011"})
    item = create(browser, "products", {**ARTICLE, "taxClass": tax, "brand": brand})
    url = "products/" + item
    data = read(browser, url)
    assert data["sku"] == "RICE-1" and data["cost"] == "700"
    assert data["barcodes"] == ["00001230", "A-01"]
    assert Decimal(data["packSize"]) == Decimal("0.25")
    assert read(browser, "products", {"barcode": "00001230"})["results"][0]["id"] == item
    assert read(browser, "products", {"barcode": "1230"})["count"] == 0
    assert read(browser, "catalog/barcodes", {"value": "A-01"})["count"] == 1
    assert (
        write(
            browser,
            url,
            {"price": "1100", "gst": "12", "reason": "Revised list", "barcodes": ["A-01"]},
            version=1,
        ).status_code
        == 200
    )
    assert write(browser, url, {"name": "Stale"}, version=1).status_code == 412
    original = Price.objects.get(amount=1055)
    assert original.ends == Price.objects.get(amount=1100).starts
    assert TaxRate.objects.get(percent=5).ends == TaxRate.objects.get(percent=12).starts
    assert read(browser, "catalog/prices", {"sku": item})["count"] == 5
    assert read(browser, url)["price"] == "1100"
    assert write(browser, url + "/archive", {"version": 2, "reason": "Retired"}).status_code == 200
    assert not read(browser, url)["active"]
    assert read(browser, "products")["count"] == 0
    assert read(browser, "products", {"status": "archived"})["count"] == 1
    assert (
        write(browser, "products", {**ARTICLE, "sku": "rice-1", "barcodes": []}).status_code == 409
    )
    assert (
        write(browser, "products", {**ARTICLE, "sku": "R2", "barcodes": ["00001230"]}).status_code
        == 409
    )
    assert Product.objects.count() == 1
    assert {"price.changed", "barcodes.changed", "products.created", "products.archived"} <= set(
        AuditEvent.objects.values_list("action", flat=True)
    )


def test_category_tree_and_variants(browser, owner):
    root = create(browser, "categories", {"name": "Grocery"})
    child = create(browser, "categories", {"name": "Rice", "parent": root})
    assert write(browser, "categories", {"name": " grocery "}).status_code == 409
    assert write(browser, "categories/" + root, {"parent": child}, version=1).status_code == 400
    assert (
        write(
            browser, "categories/" + root + "/archive", {"version": 1, "reason": "Test"}
        ).status_code
        == 409
    )
    parent = create(browser, "products", {**ARTICLE, "category": child})
    variant = create(
        browser,
        "products",
        {
            "sku": "B",
            "name": "Rice",
            "parent": parent,
            "variant": "Brown",
            "price": "400",
            "unit": "kg",
        },
    )
    assert read(browser, "products/" + variant)["parent"] == parent
    assert read(browser, "products", {"parent": parent})["count"] == 1
    assert (
        write(browser, "products/" + parent, {"name": "Long grain"}, version=1).status_code == 200
    )
    assert read(browser, "products/" + variant)["name"] == "Long grain"
    assert (
        write(
            browser, "products/" + parent + "/archive", {"version": 2, "reason": "Inactive"}
        ).status_code
        == 409
    )


@pytest.mark.parametrize(
    "bad",
    [
        {"price": 1.25},
        {"price": "0.1"},
        {"mrp": "1"},
        {"unit": "unknown"},
        {"min": "0.0000001"},
        {"reorder": "1"},
        {"gst": "101"},
        {"expiryTracking": True},
        {"barcodes": [1234]},
        {"barcodes": ["a", "a"]},
        {"qty": 100},
    ],
)
def test_invalid_article(browser, owner, bad):
    assert write(browser, "products", {**ARTICLE, **bad}).status_code == 400
    assert not SKU.objects.exists() and not Command.objects.exists()


def test_conversion_precision_and_replacement(browser, owner):
    item = create(browser, "products", ARTICLE)
    path = "catalog/conversions"
    values = {"sku": item, "unit": "g", "numerator": 1, "denominator": 1000}
    for changes in ({"unit": "kg"}, {"unit": "pcs"}, {"numerator": 0}, {"denominator": 3}):
        assert write(browser, path, {**values, **changes}, version=1).status_code == 400
    assert write(browser, path, values, version=1).status_code == 201
    assert write(browser, path, {**values, "numerator": 2}, version=2).status_code == 201
    assert UnitConversion.objects.filter(valid_to=None).count() == 1
    assert write(browser, "products/" + item, {"unit": "g"}, version=3).status_code == 400
    assert (
        write(
            browser, "catalog/units", {"code": "box", "dimension": "count", "scale": 2}
        ).status_code
        == 400
    )


@pytest.mark.parametrize(
    "resource,extra",
    [
        ("customers", {"shipping": "Warehouse", "pricing": "Wholesale", "discount": "0.125"}),
        ("suppliers", {"terms_days": 30}),
    ],
)
def test_directories(browser, owner, resource, extra):
    values = {
        "name": "Trade",
        "phone": "9111111111",
        "email": "contact@example.invalid",
        "address": "Market Road",
        **extra,
    }
    item = create(browser, resource, values)
    assert write(browser, resource, values).status_code == 409
    assert (
        write(
            browser, resource + "/" + item, {"name": "New", "address": "Second road"}, version=1
        ).status_code
        == 200
    )
    current = read(browser, resource, {"search": "new", "sort": "-name", "page_size": 1})
    assert current["count"] == 1 and current["results"][0]["address"] == "Second road"
    assert "due" not in current["results"][0]
    assert (
        write(
            browser, resource + "/" + item + "/archive", {"version": 2, "reason": "Retired"}
        ).status_code
        == 200
    )
    assert read(browser, resource)["count"] == 0
    assert not any(values["email"] in str(r) for r in Command.objects.values())


def test_query_bound_and_pagination(browser, owner):
    create(browser, "products", ARTICLE)
    with CaptureQueriesContext(connection) as before:
        read(browser, "products")
    for index in range(4):
        create(browser, "products", {**ARTICLE, "sku": str(index), "barcodes": []})
    with CaptureQueriesContext(connection) as after:
        assert read(browser, "products")["count"] == 5
    assert len(after) <= len(before) + 1
    result = read(browser, "products", {"page": 2, "page_size": 2, "sort": "sku", "search": "Rice"})
    assert [r["sku"] for r in result["results"]] == ["2", "3"]


def test_permissions_replay_and_scope(browser, owner, password):
    key = uuid4()
    product = write(browser, "products", ARTICLE, key).json()["resourceId"]
    assert read(browser, f"commands/{key}")["result"]["resourceId"] == product
    assert read(browser, "audit")["count"] > 0
    assert (
        write(browser, "products", {**ARTICLE, "context": {"branch": str(uuid4())}}).status_code
        == 403
    )
    scope = {
        "branch": str(Branch.objects.get().pk),
        "terminal": str(Terminal.objects.get().pk),
        "site": str(Site.objects.get(warehouse=None).pk),
    }
    assert write(browser, "categories", {"name": "bad", "context": scope}).status_code == 403
    cashier = User.objects.create_user("cash@example.invalid", password, display_name="Cashier")
    cashier.groups.add(Group.objects.get(name="Cashier"))
    other = Browser()
    assert other.auth("login", email=cashier.email, password=password).status_code == 200
    assert other.get("/api/v2/products/").status_code == 403
    BranchAccess.objects.create(user=cashier, branch=Branch.objects.get())
    assert "cost" not in read(other, "products/" + product)
    assert read(other, "catalog/prices")["count"] == 3
    assert write(other, "products", ARTICLE, key).status_code == 403
    assert write(other, "products/" + product, {"price": "200"}, version=1).status_code == 403
    assert write(other, "products/import", {"csv": "invalid"}).status_code == 403
    assert (
        write(
            other, "products/" + product + "/archive", {"version": 1, "reason": "denied"}
        ).status_code
        == 403
    )
    for path in ("audit", "suppliers", "products/export"):
        assert other.get("/api/v2/" + path + "/").status_code == 403
    assert other.get(f"/api/v2/commands/{key}/").status_code == 404
    assert other.get("/api/v2/products/", {"branch": str(uuid4())}).status_code == 403


def test_csv_atomicity_and_formula_protection(browser, owner):
    header = ",".join(HEADER) + "\n"
    first = "=1+2,TEST,12.35,9,5,00001,pcs,,\n"
    text = header + first
    for row in (
        "Other,test,10,2,5,,pcs,,",
        "Other,B,10,2,5,00001,pcs,,",
        "Other,B,1.001,2,5,,pcs,,",
        "Other,B,10,2,5,,fake,,",
    ):
        assert write(browser, "products/import", {"csv": text + row}).status_code == 400
        assert not SKU.objects.exists()
    assert write(browser, "products/import", {"csv": text}).status_code == 201
    response = browser.get("/api/v2/products/export/")
    assert (
        response.status_code == 200
        and b"'=1+2" in response.content
        and b"00001" in response.content
    )
    assert Price.objects.filter(amount=1235).exists()


def test_sealed_command_and_rollback(browser, owner, monkeypatch):
    key = uuid4()

    def failed(*args, **kwargs):
        raise RuntimeError("Audit unavailable")

    with monkeypatch.context() as patch:
        patch.setattr(AuditEvent.objects, "bulk_create", failed)
        with pytest.raises(RuntimeError):
            write(browser, "products", ARTICLE, key)
    assert (
        not Command.objects.exists() and not SKU.objects.exists() and not Barcode.objects.exists()
    )
    response = write(browser, "products", ARTICLE, key)
    assert response.status_code == 201
    assert (
        write(browser, "products", dict(reversed(list(ARTICLE.items()))), key).json()
        == response.json()
    )
    assert (
        write(browser, "products", {**ARTICLE, "name": "Another"}, key).json()["code"]
        == "duplicate_mismatch"
    )
    assert Command.objects.count() == SKU.objects.count() == 1
    conflict_key = uuid4()
    conflict = write(browser, "products", ARTICLE, conflict_key)
    assert conflict.status_code == 409
    assert write(browser, "products", ARTICLE, conflict_key).json() == conflict.json()


@pytest.mark.django_db(transaction=True)
def test_parallel_command(browser, owner):
    key = uuid4()
    barrier = Barrier(2)

    def submit():
        try:
            client = Browser()
            client.cookies.update(browser.cookies)
            barrier.wait(timeout=10)
            response = write(client, "products", ARTICLE, key)
            return response.status_code, response.json()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(submit) for _ in range(2)]
        first, second = [job.result() for job in jobs]
    assert first == second and first[0] == 201
    assert Command.objects.count() == SKU.objects.count() == 1
    assert AuditEvent.objects.filter(action="products.created").count() == 1


def test_dedicated_price_and_barcode_commands(browser, owner):
    item = create(browser, "products", ARTICLE)
    assert (
        write(browser, "catalog/barcodes", {"sku": item, "value": "000081"}, version=1).status_code
        == 200
    )
    assert read(browser, "products", {"barcode": "000081"})["results"][0]["id"] == item
    values = {"sku": item, "list": "Retail", "amount": "1100", "reason": "Update"}
    assert write(browser, "catalog/prices", values, version=1).status_code == 412
    assert write(browser, "catalog/prices", values, version=2).status_code == 200
    assert read(browser, "products/" + item)["price"] == "1100"


@pytest.mark.parametrize(
    ("role", "allowed"),
    [
        ("Super Admin", {"products", "customers", "suppliers", "audit"}),
        ("Business Owner", {"products", "customers", "suppliers", "audit"}),
        ("Business Admin", {"products", "customers", "suppliers", "audit"}),
        ("Manager", {"products", "customers", "suppliers"}),
        ("Inventory Manager", {"products", "suppliers"}),
        ("Accountant", {"products", "customers", "suppliers"}),
        ("Cashier", {"products", "customers"}),
        ("Employee", set()),
    ],
)
def test_resource_permissions(browser, owner, role, allowed):
    owner.groups.set([Group.objects.get(name=role)])
    identity = browser.get("/api/v1/auth/session/").json()
    for resource in ("products", "customers", "suppliers", "audit"):
        assert browser.get(f"/api/v2/{resource}/").status_code == (
            200 if resource in allowed else 403
        )
        if resource != "audit":
            assert (resource in identity["permissions"]) == (resource in allowed)
    if role in ("Employee", "Cashier", "Accountant", "Inventory Manager"):
        assert write(browser, "products", ARTICLE).status_code == 403


def test_command_scope_and_permission_change(browser, owner):
    key = uuid4()
    context = {
        "branch": str(Branch.objects.get().pk),
        "site": str(Site.objects.get(warehouse=None).pk),
    }
    data = {"name": "Dairy", "context": context}
    assert write(browser, "categories", data, key).status_code == 201
    assert write(browser, "categories", {"name": "Dairy"}, key).status_code == 409
    assert (
        browser.send("v2/categories", {"commandId": str(uuid4()), "name": "No key"}).status_code
        == 400
    )
    assert write(browser, "categories", {**data, "commandId": str(uuid4())}).status_code == 400
    owner.groups.set([Group.objects.get(name="Cashier")])
    assert write(browser, "categories", data, key).status_code == 403
    assert browser.get(f"/api/v2/commands/{key}/").status_code == 403


def test_entire_published_contract():
    from pathlib import Path

    import yaml
    from drf_spectacular.generators import SchemaGenerator
    from drf_spectacular.validation import validate_schema

    schema = SchemaGenerator().get_schema(public=True)
    validate_schema(schema)
    doc = yaml.safe_load(
        (
            Path(__file__).resolve().parents[2] / "docs/backend-handoff/API_SPECIFICATION.yaml"
        ).read_text()
    )
    assert doc["info"]["version"] == schema["info"]["version"]
    published = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") in ("django-14.1", "django-14.2", "django-14.3")
    }
    previous = {
        (path, method)
        for path, method in published
        if doc["paths"][path[4:]][method]["x-implementation"] != "django-14.3"
    }
    assert len(previous) == 66
    assert len(published) == 92
    stock = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") == "django-14.4"
    }
    assert len(stock) == 21 and not stock & published
    published |= stock
    additions = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") == "django-14.4b"
    }
    assert len(additions) == 8 and not additions & published
    published |= additions
    register = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") == "django-14.5"
    }
    assert len(register) == 25 and not register & published
    published |= register
    safeguards = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") == "django-14.5b"
    }
    assert safeguards == {
        ("/api/v2/" + suffix + "/", "post")
        for suffix in ("pos/prepare", "pos/resolve", "returns/{id}/handover")
    }
    assert not safeguards & published
    published |= safeguards
    offline = {
        ("/api" + path, method)
        for path, ops in doc["paths"].items()
        for method, op in ops.items()
        if op.get("x-implementation") == "django-14.6"
    }
    assert len(offline) == 10 and not offline & published
    published |= offline
    validate_schema(doc)
    assert published == {(path, method) for path, ops in schema["paths"].items() for method in ops}
    for path, method in published:
        actual = schema["paths"][path][method]
        stated = doc["paths"][path[4:]][method]
        assert set(actual["responses"]) <= set(stated["responses"])
        if method != "get" and stated["x-implementation"] in {
            "django-14.2",
            "django-14.3",
            "django-14.4",
            "django-14.4b",
            "django-14.5",
            "django-14.5b",
            "django-14.6",
        }:
            assert {"$ref": "#/components/parameters/Csrf"} in stated["parameters"]
            if not path.endswith(("/import-preview/", "/pos/quote/")):
                assert {"$ref": "#/components/parameters/Idempotency"} in stated["parameters"]

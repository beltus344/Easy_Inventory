import secrets
from importlib import import_module

import pytest
from django.apps import apps
from django.conf import settings
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.db import connection
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.business.models import Installation
from apps.business.setup import issue_activation


@pytest.fixture(scope="session")
def django_db_setup(django_db_blocker):
    # The application role deliberately lacks CREATEDB. Only use the dedicated test database.
    if (
        settings.SETTINGS_MODULE != "config.settings.testing"
        or connection.settings_dict["NAME"] != "test_easy_inventory_dev"
    ):
        raise RuntimeError("Refusing to run tests outside the isolated test database.")
    with django_db_blocker.unblock():
        connection.ensure_connection()
        call_command("migrate", verbosity=0, interactive=False)
        if Installation.objects.exists() or User.objects.exists():
            raise RuntimeError(
                "Test database contains existing businesses or users. Inspect it first."
            )


@pytest.fixture(autouse=True)
def default_roles(db):
    # Transaction tests flush the test tables, including data migration rows.
    if not Group.objects.filter(name="Employee").exists():
        import_module("apps.accounts.migrations.0002_roles").seed(apps, None)
        import_module("apps.accounts.migrations.0004_master_grants").seed(apps, None)
        import_module("apps.accounts.migrations.0006_finance_grants").seed(apps, None)
        import_module("apps.accounts.migrations.0008_stock_grants").seed(apps, None)
        import_module("apps.accounts.migrations.0010_pos_grants").seed(apps, None)
    if not apps.get_model("products", "Unit").objects.exists():
        import_module("apps.products.migrations.0002_reference_data").seed(apps, None)


class Browser(APIClient):
    def __init__(self):
        super().__init__(enforce_csrf_checks=True)
        assert self.get("/api/v1/auth/csrf/").status_code == 200

    def send(self, path, data=None, method="post"):
        return getattr(self, method)(
            "/api/" + path + "/",
            data or {},
            format="json",
            HTTP_X_CSRFTOKEN=self.cookies["csrftoken"].value,
        )

    def auth(self, action, **data):
        return self.send("v1/auth/" + action, data)


@pytest.fixture
def browser():
    return Browser()


@pytest.fixture
def password():
    return secrets.token_urlsafe(24)


@pytest.fixture
def business(password):
    return dict(
        name="Corner shop",
        legalName="Corner Retail",
        businessType="Retail",
        address="Market Road",
        phone="9888888888",
        email="office@example.invalid",
        registration="Unregistered",
        state="Karnataka",
        yearStart="2026-04-01",
        currency="INR",
        zone="Asia/Kolkata",
        taxMode="Inclusive",
        branchName="North",
        city="Bengaluru",
        warehouseName="Depot",
        terminalName="Till",
        payment="Cash",
        prefix="INV",
        thermal="80mm",
        paper="A4",
        ownerName="Test Owner",
        ownerEmail="owner@example.invalid",
        password=password,
    )


@pytest.fixture
def owner(browser, business):
    assert browser.send("v2/installation/claim", {"token": issue_activation()}).status_code == 200
    assert browser.send("v2/installation/complete", business).status_code == 200
    assert (
        browser.auth(
            "login", email=business["ownerEmail"], password=business["password"]
        ).status_code
        == 200
    )
    return User.objects.get(email=business["ownerEmail"])

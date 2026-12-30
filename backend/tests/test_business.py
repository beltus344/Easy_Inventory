from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import pytest
import yaml
from conftest import Browser
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, connection, connections, transaction
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone
from drf_spectacular.generators import SchemaGenerator
from drf_spectacular.validation import validate_schema

from apps.access.models import WarehouseAccess
from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.business.models import (
    Branch,
    BusinessSettings,
    FiscalYear,
    Installation,
    Registration,
    Site,
    Terminal,
    TerminalSite,
    Warehouse,
)
from apps.business.setup import issue_activation

CLAIM = "v2/installation/claim"
COMPLETE = "v2/installation/complete"
STATUS = "/api/v2/installation/status/"


def test_postgres_migrations():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT current_database(), inet_server_port(), current_setting('server_version_num')::int"
        )
        db, port, version = cursor.fetchone()
    assert db == "test_easy_inventory_dev" and port == 5434 and 160016 <= version < 170000
    executor = MigrationExecutor(connection)
    assert not executor.migration_plan(executor.loader.graph.leaf_nodes())
    assert "accounts_user" in connection.introspection.table_names()


def test_schema():
    from config.urls import foundation_urls

    schema = SchemaGenerator(patterns=foundation_urls).get_schema(public=True)
    validate_schema(schema)
    assert len(schema["paths"]) == 17
    assert "/api/v1/workspace/" not in schema["paths"]
    spec_path = Path(__file__).resolve().parents[2] / "docs/backend-handoff/API_SPECIFICATION.yaml"
    document = yaml.safe_load(spec_path.read_text())
    implemented = {
        ("/api" + path, method)
        for path, operations in document["paths"].items()
        for method, operation in operations.items()
        if operation.get("x-implementation") == "django-14.1"
    }
    assert implemented == {
        (path, method) for path, operations in schema["paths"].items() for method in operations
    }


def test_setup_rolls_back_after_partial_write(browser, business, monkeypatch):
    def unavailable(**kwargs):
        raise RuntimeError("Synthetic location failure")

    assert browser.send(CLAIM, {"token": issue_activation()}).status_code == 200
    with monkeypatch.context() as patch:
        patch.setattr(TerminalSite.objects, "create", unavailable)
        with pytest.raises(RuntimeError, match="Synthetic location failure"):
            browser.send(COMPLETE, business)
    assert not User.objects.exists() and not Branch.objects.exists()
    assert not AuditEvent.objects.filter(action="branch.created").exists()
    assert browser.get(STATUS).json() == {"complete": False, "claimed": True}
    assert browser.send(COMPLETE, business).status_code == 200


def test_expiry_after_claim(browser, business):
    assert browser.send(CLAIM, {"token": issue_activation()}).status_code == 200
    Installation.objects.update(expires_at=timezone.now())
    assert browser.send(COMPLETE, business).status_code == 403
    assert not User.objects.exists()


def test_private_command_and_expiry(browser, business, tmp_path, capsys):
    target = tmp_path / "setup"
    call_command("issue_setup", output=target)
    token = target.read_text().strip()
    assert token and token not in capsys.readouterr().out
    assert target.stat().st_mode & 0o777 == 0o600
    with pytest.raises(CommandError):
        call_command("issue_setup", output=target)
    assert browser.get(STATUS).json() == {"complete": False, "claimed": False}
    assert browser.send(COMPLETE, business).status_code == 403
    assert browser.send(CLAIM, {"token": "wrong"}).status_code == 403
    Installation.objects.update(expires_at=timezone.now())
    assert browser.send(CLAIM, {"token": token}).status_code == 403
    assert not User.objects.exists()


def test_claim_ownership_and_reuse(browser, business):
    token = issue_activation()
    assert browser.send(CLAIM, {"token": token}).status_code == 200
    other = Browser()
    assert not other.get(STATUS).json()["claimed"]
    assert other.send(CLAIM, {"token": token}).status_code == 403
    assert other.send(COMPLETE, business).status_code == 403
    assert browser.send(COMPLETE, {**business, "registration": "Registered"}).status_code == 400
    assert not User.objects.exists()
    assert (
        browser.send(
            COMPLETE, {**business, "registration": "Registered", "gstin": "29ABCDE1234F1Z5"}
        ).status_code
        == 200
    )
    assert Registration.objects.get().pk == Branch.objects.get().registration_id
    assert browser.send(COMPLETE, business).status_code == 403
    assert browser.send(CLAIM, {"token": token}).status_code == 403
    with pytest.raises(ValueError):
        issue_activation()
    assert token not in str(list(AuditEvent.objects.values()))
    assert token not in str(list(Installation.objects.values()))
    assert browser.get(STATUS).json() == {"complete": True, "claimed": False}


def test_setup_relationships_and_audit(browser, owner):
    assert not owner.is_staff and not owner.is_superuser
    assert owner.groups.get().name == "Business Owner"
    assert not Registration.objects.exists()
    assert str(FiscalYear.objects.get().ends) == "2027-04-01"
    assert BusinessSettings.objects.get().installation.completed_at
    assert Terminal.objects.get().sites.count() == 2
    assert WarehouseAccess.objects.get().user == owner
    event = AuditEvent.objects.get(action="setup.completed")
    actions = set(
        AuditEvent.objects.filter(request_id=event.request_id, actor=owner).values_list(
            "action", flat=True
        )
    )
    assert {
        "branch.created",
        "warehouse.created",
        "terminal.created",
        "user.created",
        "access.changed",
        "roles.changed",
    } <= actions
    with pytest.raises(ValueError):
        event.save()
    with pytest.raises(IntegrityError), transaction.atomic():
        Installation.objects.create(expires_at=timezone.now(), activation_digest="another")


@pytest.mark.django_db(transaction=True)
def test_racing_installation(browser, business):
    barrier = Barrier(2)

    def issue():
        try:
            barrier.wait(timeout=10)
            return issue_activation()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        tokens = [job.result() for job in [pool.submit(issue), pool.submit(issue)]]
    assert Installation.objects.count() == 1
    assert sorted(browser.send(CLAIM, {"token": t}).status_code for t in tokens) == [200, 403]

    def complete():
        try:
            client = Browser()
            client.cookies.update(browser.cookies)
            barrier.wait(timeout=10)
            return client.send(COMPLETE, business).status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = [job.result() for job in [pool.submit(complete), pool.submit(complete)]]
    assert sorted(results) == [200, 403]
    assert User.objects.count() == Branch.objects.count() == Warehouse.objects.count() == 1
    assert Site.objects.count() == TerminalSite.objects.count() == 2

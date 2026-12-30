import secrets

import pytest
from conftest import Browser
from django.db import IntegrityError, transaction

from apps.access.models import BranchAccess, WarehouseAccess
from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.business.models import Branch, Site, Terminal, TerminalSite, Warehouse


@pytest.fixture
def staff(owner):
    return {
        "name": "Operator",
        "email": "employee@example.invalid",
        "password": secrets.token_urlsafe(24),
        "branches": [str(Branch.objects.get().pk)],
        "warehouses": [str(Warehouse.objects.get().pk)],
        "roles": ["Inventory Manager", "Cashier"],
    }


@pytest.fixture
def other_branch(owner):
    initial = Branch.objects.get()
    return Branch.objects.create(
        installation=initial.installation,
        name="East",
        code="B02",
        city="East",
        state="East",
        address="East",
    )


def test_location_isolation(browser, staff, other_branch):
    private = Warehouse.objects.create(branch=other_branch, name="East depot", code="W02")
    Site.objects.create(branch=other_branch, warehouse=private, code="EAST")
    initial = Branch.objects.get(code="B01")
    hidden = Warehouse.objects.create(branch=initial, name="Restricted", code="W03")
    Site.objects.create(branch=initial, warehouse=hidden, code="HIDDEN")
    assert browser.get("/api/v2/branches/").json()["count"] == 1
    assert browser.get(f"/api/v2/warehouses/?branch={other_branch.pk}").json()["results"] == []
    assert browser.get("/api/v2/warehouses/?branch=bad").status_code == 400
    response = browser.get("/api/v2/warehouses/?page_size=1").json()
    assert response["count"] == 1 and response["results"][0]["id"] == staff["warehouses"][0]
    for changes in (
        {"branches": [str(other_branch.pk)]},
        {"warehouses": [str(private.pk)]},
        {"warehouses": [str(hidden.pk)]},
    ):
        assert browser.send("v2/users", {**staff, **changes}).status_code == 403
    assert User.objects.count() == 1
    Site.objects.filter(warehouse__code="W01").update(active=False)
    assert browser.get("/api/v2/warehouses/").json()["count"] == 0
    initial.active = False
    initial.save()
    assert browser.get("/api/v2/branches/").json()["count"] == 0
    assert AuditEvent.objects.filter(action="branch.changed").exists()


def test_delegation_and_invalidation(browser, owner, staff):
    for role in ["Super Admin", "Business Owner"]:
        assert browser.send("v2/users", {**staff, "roles": [role]}).status_code == 403
    created = browser.send("v2/users", staff)
    assert created.status_code == 201
    data = created.json()
    assert "password" not in data and set(data["roles"]) == set(staff["roles"])
    assert browser.get("/api/v2/users/").json()["results"] == [data]
    assert browser.send("v2/users", staff).status_code == 400
    update = {k: data[k] for k in ("active", "version", "branches", "warehouses", "roles")}
    path = f"v2/users/{data['id']}/access"
    assert browser.send(f"v2/users/{owner.pk}/access", update, "patch").status_code == 404
    operator = Browser()
    credentials = {"email": staff["email"], "password": staff["password"]}
    assert operator.auth("login", **credentials).status_code == 200
    assert operator.send(path, {**update, "roles": ["Business Owner"]}, "patch").status_code == 403
    assert operator.send("v2/users", staff).status_code == 403
    change = browser.send(path, {**update, "roles": ["Business Admin"]}, "patch")
    assert change.status_code == 200 and change.json()["version"] == 2
    assert operator.get("/api/v1/auth/session/").status_code == 401
    assert browser.send(path, update, "patch").status_code == 409
    assert operator.auth("login", **credentials).status_code == 200
    assert (
        operator.send(
            "v2/users", {**staff, "email": "other@example.invalid", "roles": ["Business Admin"]}
        ).status_code
        == 403
    )
    assert browser.send(path, {**update, "version": 2, "active": False}, "patch").status_code == 200
    assert operator.get("/api/v1/auth/session/").status_code == 401
    assert operator.auth("login", **credentials).status_code == 401
    assert AuditEvent.objects.filter(
        actor=owner, action="user.deactivated", entity_id=data["id"]
    ).exists()


def test_overlapping_user_scope(browser, staff, other_branch):
    user = browser.send("v2/users", staff).json()
    BranchAccess.objects.create(branch=other_branch, user_id=user["id"])
    assert browser.get("/api/v2/users/").json()["count"] == 0
    assert browser.send(f"v2/users/{user['id']}/access", {}, "patch").status_code == 404


@pytest.mark.django_db(transaction=True)
def test_cross_branch_constraints(owner, other_branch):
    terminal = Terminal.objects.get()
    foreign = Site.objects.create(branch=other_branch, code="B02-SHOP")
    storage = Warehouse.objects.create(branch=other_branch, code="W02", name="East warehouse")
    for branch in (other_branch, terminal.branch):
        with pytest.raises(IntegrityError), transaction.atomic():
            TerminalSite.objects.create(branch=branch, terminal=terminal, site=foreign)
        with pytest.raises(IntegrityError), transaction.atomic():
            WarehouseAccess.objects.create(user=owner, warehouse=storage, branch=branch)
    with pytest.raises(IntegrityError), transaction.atomic():
        Site.objects.create(branch=terminal.branch, warehouse=storage, code="WRONG")

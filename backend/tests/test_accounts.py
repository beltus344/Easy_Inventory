import secrets
from datetime import timedelta

import pytest
from conftest import Browser
from django.contrib.auth.models import Group
from django.core import mail
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from apps.access.policy import ROLES
from apps.accounts.models import LoginEvent, User
from apps.audit.models import AuditEvent

SESSION = "/api/v1/auth/session/"


@pytest.fixture
def user(password):
    account = User.objects.create_user(
        "  Staff@Example.invalid  ", password, display_name="Operator"
    )
    account.groups.add(Group.objects.get(name="Cashier"))
    return account


def test_identity_and_unique_email(user, password):
    assert user.email == "staff@example.invalid"
    assert user.password != password and user.check_password(password)
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create_user(user.email.upper())
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.filter(pk=user.pk).update(email="Other@example.invalid")


@pytest.mark.parametrize("role", ROLES)
def test_role_access(browser, user, password, role):
    user.groups.set([Group.objects.get(name=role)])
    response = browser.auth("login", email=user.email.upper(), password=password)
    assert response.status_code == 200
    identity = response.json()
    assert identity["role"] == role and identity["roles"] == [role]
    assert identity["permissions"] == (
        ["profile", "me"]
        if role == "Employee"
        else ["profile", "dashboard", "branches", "warehouses"]
    )
    assert not user.is_superuser and not user.is_staff
    assert browser.get(SESSION).json() == identity
    for resource in ["users", "roles", "permissions"]:
        response = browser.get(f"/api/v2/{resource}/")
        assert response.status_code == (200 if role in ROLES[:3] else 403)
    assert browser.get("/api/v2/branches/").status_code == (403 if role == "Employee" else 200)


def test_anonymous_and_authenticated_csrf(browser, user, password):
    guest = APIClient(enforce_csrf_checks=True)
    for path in (
        "v1/auth/login",
        "v1/auth/reset",
        "v1/auth/forgot",
        "v2/installation/claim",
        "v2/installation/complete",
    ):
        assert guest.post(f"/api/{path}/", {}, format="json").status_code == 403
    for path in (
        "v1/auth/session",
        "v2/users",
        "v2/roles",
        "v2/permissions",
        "v2/branches",
        "v2/warehouses",
    ):
        assert guest.get(f"/api/{path}/").status_code == 401
    assert browser.auth("login", email=user.email, password=password).status_code == 200
    assert browser.post("/api/v1/auth/logout/").status_code == 403
    response = browser.get(SESSION)
    assert "no-store" in response["Cache-Control"]
    assert response.cookies["sessionid"]["httponly"]
    assert browser.auth("logout").status_code == 200
    assert browser.get(SESSION).status_code == 401
    assert AuditEvent.objects.filter(actor=user, action="logout").exists()


def test_superuser_flag_does_not_grant_app_roles(browser, user, password):
    user.is_superuser = True
    user.is_staff = True
    user.save()
    user.groups.clear()
    assert browser.auth("login", email=user.email, password=password).status_code == 403
    assert browser.get("/api/v2/users/").status_code == 401


def test_reset_mail_failure_keeps_response_generic(browser, user, monkeypatch):
    def unavailable(*args):
        raise OSError("Synthetic mail failure")

    monkeypatch.setattr("apps.accounts.views.send_mail", unavailable)
    denied = browser.auth("forgot", email=user.email)
    unknown = browser.auth("forgot", email="missing@example.invalid")
    assert denied.json() == unknown.json() == {"ok": True}
    assert AuditEvent.objects.filter(action="password.delivery_failed").exists()


def test_generic_denial_and_throttle(browser, user, password):
    unknown = browser.auth("login", email="unknown@example.invalid", password=password)
    for _ in range(5):
        response = browser.auth("login", email=user.email, password=password + "!")
        assert response.status_code == unknown.status_code == 401
        assert response.json()["detail"] == unknown.json()["detail"]
    assert browser.auth("login", email=user.email, password=password).status_code == 429
    assert LoginEvent.objects.count() == 6
    assert AuditEvent.objects.filter(action="login.denied").count() == 6
    assert user.email not in str(list(LoginEvent.objects.values()))


@pytest.mark.parametrize(("key", "seconds"), [("seen", 900), ("issued", 28800)])
def test_expiry(browser, user, password, key, seconds):
    browser.auth("login", email=user.email, password=password)
    session = browser.session
    session[key] -= seconds
    session.save()
    assert browser.get(SESSION).status_code == 401
    assert AuditEvent.objects.filter(action="session.expired", actor=user).exists()


def test_revoke_all_sessions(browser, user, password):
    second = Browser()
    for client in (browser, second):
        assert client.auth("login", email=user.email, password=password).status_code == 200
    assert browser.auth("revoke").status_code == 200
    assert browser.get(SESSION).status_code == second.get(SESSION).status_code == 401


def test_password_change(browser, user, password):
    second = Browser()
    for client in (browser, second):
        client.auth("login", email=user.email, password=password)
    new = secrets.token_urlsafe(24)
    assert browser.auth("change", old=new, password=new).status_code == 400
    assert browser.auth("change", old=password, password=new).status_code == 200
    assert browser.get(SESSION).status_code == 200
    assert second.get(SESSION).status_code == 401
    user.refresh_from_db()
    assert user.check_password(new)


def test_reset_is_private_single_use_and_expires(browser, user, password, monkeypatch):
    browser.auth("login", email=user.email, password=password)
    other = Browser()
    response = other.auth("forgot", email="unknown@example.invalid")
    assert not mail.outbox
    assert other.auth("forgot", email=user.email).json() == response.json() == {"ok": True}
    token = mail.outbox[0].body.splitlines()[-1]
    new = secrets.token_urlsafe(24)
    payload = {"email": user.email, "token": token, "password": new}
    with monkeypatch.context() as m:
        m.setattr(
            "django.contrib.auth.tokens.default_token_generator._now",
            lambda: timezone.localtime().replace(tzinfo=None) + timedelta(days=1),
        )
        assert other.auth("reset", **payload).status_code == 400
    assert other.auth("reset", **payload).status_code == 200
    assert other.auth("reset", **payload).status_code == 400
    assert browser.get(SESSION).status_code == 401
    assert other.auth("login", email=user.email, password=new).status_code == 200
    audit = str(list(AuditEvent.objects.values()))
    assert all(
        v not in audit for v in (password, new, token, user.email, other.cookies["sessionid"].value)
    )

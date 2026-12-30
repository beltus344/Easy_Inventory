import secrets
from datetime import timedelta

from django.contrib.auth.models import Group
from django.db import connection, transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.exceptions import PermissionDenied
from rest_framework.serializers import ValidationError

from apps.access.models import BranchAccess, WarehouseAccess
from apps.accounts.models import User
from apps.audit.models import location_actor, record

from .models import (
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


def digest(value):
    return salted_hmac("installation", value, algorithm="sha256").hexdigest()


def locked_installation():
    # Row locks alone do not serialize the very first installer invocation.
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended('easy-inventory.setup',0))")
    return Installation.objects.select_for_update().first()


@transaction.atomic
def issue_activation():
    business = locked_installation() or Installation()
    if business.completed_at:
        raise ValueError("Installation already complete.")
    token = secrets.token_urlsafe(40)
    business.activation_digest = digest(token)
    business.claim_digest = ""
    business.expires_at = timezone.now() + timedelta(minutes=30)
    business.save()
    record(None, "setup.issued", business)
    return token


def pending(business):
    return bool(business and not business.completed_at and business.expires_at > timezone.now())


def owns_claim(business, request):
    proof = request.session.get("setup_claim")
    return bool(
        pending(business) and proof and constant_time_compare(business.claim_digest, digest(proof))
    )


@transaction.atomic
def claim(request, token):
    business = locked_installation()
    if not pending(business) or not constant_time_compare(
        business.activation_digest, digest(token)
    ):
        raise PermissionDenied("Invalid or expired activation code.")
    proof = secrets.token_urlsafe(40)
    business.activation_digest = ""
    business.claim_digest = digest(proof)
    business.save()
    request.session.flush()
    request.session["setup_claim"] = proof
    record(request, "setup.claimed", business)


def create_locations(business, owner, registration, values):
    branch = Branch.objects.create(
        installation=business,
        code="B01",
        name=values["branchName"],
        registration=registration,
        city=values["city"],
        state=business.state,
        address=business.address,
    )
    shop = Site.objects.create(branch=branch, code="B01-SHOP")
    warehouse = Warehouse.objects.create(branch=branch, code="W01", name=values["warehouseName"])
    storage = Site.objects.create(branch=branch, code="B01-W01", warehouse=warehouse)
    terminal = Terminal.objects.create(branch=branch, code="T01", name=values["terminalName"])
    for site in (shop, storage):
        TerminalSite.objects.create(branch=branch, terminal=terminal, site=site)
    BranchAccess.objects.create(branch=branch, user=owner)
    WarehouseAccess.objects.create(branch=branch, warehouse=warehouse, user=owner)


@transaction.atomic
def complete(request, values):
    business = locked_installation()
    if not owns_claim(business, request):
        raise PermissionDenied("Setup authorization is missing or expired.")
    if User.objects.filter(email=values["ownerEmail"]).exists():
        raise ValidationError({"ownerEmail": "Cannot create this owner."})
    owner = User.objects.create_user(
        values["ownerEmail"], values["password"], display_name=values["ownerName"]
    )
    owner.groups.add(Group.objects.get(name="Business Owner"))
    business.legal_name = values["legalName"]
    business.display_name = values["name"]
    business.business_type = values["businessType"]
    business.address = values["address"]
    business.state = values["state"]
    business.email = values["email"]
    business.phone = values["phone"]
    business.logo = values["image"]
    business.claim_digest = ""
    business.expires_at = None
    business.completed_at = timezone.now()
    business.save()
    BusinessSettings.objects.create(
        installation=business,
        tax_mode=values["taxMode"],
        payment=values["payment"],
        prefix=values["prefix"],
        thermal=values["thermal"],
        paper=values["paper"],
        footer=values["footer"],
    )
    registration = None
    if values["gstin"]:
        registration = Registration.objects.create(
            installation=business, gstin=values["gstin"], state=business.state
        )
    start = values["yearStart"]
    FiscalYear.objects.create(
        installation=business, starts=start, ends=start.replace(year=start.year + 1)
    )
    context = location_actor.set((request, owner))
    try:
        create_locations(business, owner, registration, values)
    finally:
        location_actor.reset(context)
    for event in ("user.created", "roles.changed", "access.changed"):
        record(request, event, owner, actor=owner)
    record(request, "setup.completed", business, actor=owner)
    return owner

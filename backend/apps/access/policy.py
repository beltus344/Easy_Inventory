from django.conf import settings
from django.contrib.auth.models import Permission
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied

from apps.business.models import Branch, Site, Warehouse

ROLES = (
    "Super Admin",
    "Business Owner",
    "Business Admin",
    "Manager",
    "Accountant",
    "Inventory Manager",
    "Cashier",
    "Employee",
)


def roles(user):
    assigned = set(user.groups.values_list("name", flat=True))
    return [name for name in ROLES if name in assigned]


def actions(user):
    if not user.is_active:
        return set()
    # Application administration is independent of Django superuser status.
    return set(
        Permission.objects.filter(
            Q(group__user=user, group__name__in=ROLES) | Q(user=user),
            content_type__app_label="accounts",
            content_type__model="user",
        ).values_list("codename", flat=True)
    )


def require(user, action):
    if action not in actions(user):
        raise PermissionDenied()


def identity(user):
    names, grants = roles(user), actions(user)
    if not names or not ({"self_service", "use_dashboard"} & grants):
        raise PermissionDenied("No active business access.")
    permissions = ["profile", "me" if "self_service" in grants else "dashboard"]
    if "select_location" in grants:
        permissions.extend(["branches", "warehouses"])
    if branches(user).exists():
        if not settings.PRODUCTION and "pos_use" in grants:
            assigned = user.terminalaccess_set.filter(
                terminal__active=True,
                terminal__terminalsite__enabled=True,
                terminal__terminalsite__site__in=sites(user),
            ).exists()
            if assigned:
                permissions.append("pos")
            if "sales_read" in grants and (assigned or "pos_review" in grants):
                permissions.append("sales")
        if {"manage_access", "view_user", "select_location"} <= grants:
            permissions.append("settings")
        for resource, grant in (
            ("inventory", "stock"),
            ("purchases", "purchase"),
            ("accounting", "journal"),
            ("billing", "document"),
            ("products", "catalog"),
            ("categories", "catalog"),
            ("customers", "customer"),
            ("suppliers", "supplier"),
        ):
            if grant + "_read" in grants:
                permissions.append(resource)
                if grant + "_write" in grants:
                    permissions.append("write:" + resource)
    return {
        "id": user.pk,
        "name": user.display_name,
        "email": user.email,
        "role": names[0],
        "roles": names,
        "permissions": permissions,
        "actions": sorted(grants),
    }


def branches(user):
    return Branch.objects.filter(
        branchaccess__user=user, active=True, installation__completed_at__isnull=False
    )


def warehouses(user):
    return Warehouse.objects.filter(
        warehouseaccess__user=user, active=True, site__active=True, branch__in=branches(user)
    )


def sites(user):
    return Site.objects.filter(
        Q(warehouse=None) | Q(warehouse__in=warehouses(user)),
        branch__in=branches(user),
        active=True,
    )


def delegable(user):
    if "manage_access" not in actions(user):
        return set()
    # Transfer of ownership and installation-wide privileges needs separate recovery controls.
    return set(ROLES[2:] if set(roles(user)).intersection(ROLES[:2]) else ROLES[3:])

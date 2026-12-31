from django.contrib.auth.models import Group, Permission
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.serializers import check_password_policy
from apps.accounts.views import revoke
from apps.audit.models import record
from apps.business.models import Terminal
from apps.pos.models import Shift

from .models import BranchAccess, TerminalAccess, WarehouseAccess
from .policy import actions, branches, delegable, require, warehouses
from .serializers import AccessChange, NewUser, PermissionInfo, RoleInfo, UserDetails


def manageable(actor):
    # Never expose a user through one overlapping site if a second grant is outside scope.
    branch = BranchAccess.objects.filter(user=OuterRef("pk"))
    warehouse = WarehouseAccess.objects.filter(user=OuterRef("pk"))
    return User.objects.filter(
        Exists(branch),
        ~Exists(branch.exclude(branch__in=branches(actor))),
        ~Exists(warehouse.exclude(warehouse__in=warehouses(actor))),
        ~Exists(Group.objects.filter(user=OuterRef("pk")).exclude(name__in=delegable(actor))),
        is_staff=False,
        is_superuser=False,
        user_permissions__isnull=True,
    ).exclude(pk=actor.pk)


def assign(request, actor, user, values):
    names = set(values["roles"])
    if not names <= delegable(actor):
        raise PermissionDenied()
    groups = list(Group.objects.filter(name__in=names))
    scoped = list(
        warehouses(actor).filter(pk__in=values["warehouses"], branch_id__in=values["branches"])
    )
    granted = set(branches(actor).filter(pk__in=values["branches"]).values_list("pk", flat=True))
    if (
        len(groups) != len(names)
        or len(scoped) != len(values["warehouses"])
        or granted != set(values["branches"])
    ):
        raise PermissionDenied()
    user.groups.set(groups)
    # Check proposed role grants even when reactivating a disabled operator.
    proposed = set(
        Permission.objects.filter(
            group__in=groups, content_type__app_label="accounts", content_type__model="user"
        ).values_list("codename", flat=True)
    )
    if not proposed.issubset(actions(actor) | {"self_service"}):
        raise PermissionDenied()
    terminals = values.get(
        "terminals", list(user.terminalaccess_set.values_list("terminal_id", flat=True))
    )
    if terminals and (
        "pos_use" not in proposed
        or Terminal.objects.filter(pk__in=terminals, branch_id__in=granted, active=True).count()
        != len(terminals)
    ):
        raise PermissionDenied()
    if Shift.objects.filter(operator=user, closed_at=None).exists() and values.get("active", True):
        if (
            Shift.objects.filter(operator=user, closed_at=None)
            .exclude(terminal_id__in=terminals, branch_id__in=granted)
            .exists()
            or Shift.objects.filter(operator=user, closed_at=None, site__warehouse__isnull=False)
            .exclude(site__warehouse__in=scoped)
            .exists()
        ):
            raise serializers.ValidationError("Close the active shift before moving this operator.")
    TerminalAccess.objects.filter(user=user).exclude(terminal_id__in=terminals).delete()
    TerminalAccess.objects.bulk_create(
        [TerminalAccess(user=user, terminal_id=t) for t in terminals], ignore_conflicts=True
    )
    WarehouseAccess.objects.filter(user=user).delete()
    BranchAccess.objects.filter(user=user).delete()
    BranchAccess.objects.bulk_create([BranchAccess(user=user, branch_id=b) for b in granted])
    WarehouseAccess.objects.bulk_create(
        [WarehouseAccess(user=user, warehouse=w, branch_id=w.branch_id) for w in scoped]
    )
    record(request, "roles.changed", user)
    record(request, "access.changed", user)


def current_actor(request, permission):
    actor = User.objects.select_for_update().get(pk=request.user.pk)
    if actor.auth_epoch != request.user.auth_epoch:
        raise PermissionDenied()
    require(actor, permission)
    return actor


class Users(generics.ListAPIView):
    serializer_class = UserDetails

    def get_queryset(self):
        require(self.request.user, "view_user")
        return (
            manageable(self.request.user)
            .prefetch_related(
                "groups", "branchaccess_set", "warehouseaccess_set", "terminalaccess_set"
            )
            .order_by("email")
        )

    @extend_schema(request=NewUser, responses={201: UserDetails})
    @transaction.atomic
    def post(self, request):
        actor = current_actor(request, "add_user")
        require(actor, "manage_access")
        form = NewUser(data=request.data)
        form.is_valid(raise_exception=True)
        values = form.validated_data
        user = User(email=values["email"], display_name=values["name"])
        check_password_policy(values["password"], user)
        user.set_password(values["password"])
        try:
            user.save()
        except IntegrityError as exc:
            raise serializers.ValidationError({"email": "Cannot create this identity."}) from exc
        record(request, "user.created", user)
        assign(request, actor, user, values)
        return Response(UserDetails(user).data, status=201)


class ChangeAccess(APIView):
    @extend_schema(request=AccessChange, responses=UserDetails)
    @transaction.atomic
    def patch(self, request, id):
        actor = current_actor(request, "manage_access")
        target = get_object_or_404(manageable(actor).select_for_update(of=("self",)), pk=id)
        if not manageable(actor).filter(pk=id).exists():
            raise NotFound()
        form = AccessChange(data=request.data)
        form.is_valid(raise_exception=True)
        values = form.validated_data
        if target.auth_epoch != values["version"]:
            return Response(
                {
                    "code": "stale_version",
                    "detail": "Refresh this user's access.",
                    "requestId": str(request.request_id),
                },
                status=409,
            )
        assign(request, actor, target, values)
        if target.is_active != values["active"]:
            target.is_active = values["active"]
            target.save(update_fields=["is_active", "updated_at"])
            record(request, "user.activated" if target.is_active else "user.deactivated", target)
        revoke(request, target, actor)
        return Response(UserDetails(target).data)


class Roles(generics.ListAPIView):
    serializer_class = RoleInfo

    def get_queryset(self):
        require(self.request.user, "manage_access")
        return Group.objects.filter(name__in=delegable(self.request.user)).order_by("name")


class Permissions(generics.ListAPIView):
    serializer_class = PermissionInfo

    def get_queryset(self):
        require(self.request.user, "manage_access")
        return Permission.objects.filter(
            content_type__app_label="accounts",
            content_type__model="user",
            codename__in=actions(self.request.user),
        ).order_by("codename")

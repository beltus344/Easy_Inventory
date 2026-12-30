from datetime import timedelta
from smtplib import SMTPException

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import connection, transaction
from django.db.models import F
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.crypto import salted_hmac
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed, Throttled
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.access.policy import identity
from apps.audit.models import record

from .authentication import begin_session
from .models import LoginEvent, User
from .serializers import (
    ChangeInput,
    EmailInput,
    Identity,
    LoginInput,
    Ok,
    ResetInput,
    check_password_policy,
)


@transaction.atomic
def limit(request, action, identifier, maximum=5):
    # Serialize the check and insert across processes, including for unknown accounts.
    origin = salted_hmac("origin", request.META.get("REMOTE_ADDR", "")).hexdigest()
    tag = salted_hmac("identity", identifier).hexdigest()
    with connection.cursor() as cursor:
        for key in (origin, tag):
            cursor.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", [key])
    recent = LoginEvent.objects.filter(
        action=action, created_at__gte=timezone.now() - timedelta(minutes=15)
    )
    if (
        recent.filter(identity_tag=tag).count() >= maximum
        or recent.filter(origin_tag=origin).count() >= 50
    ):
        raise Throttled(wait=900)
    return LoginEvent.objects.create(
        request_id=request.request_id, action=action, identity_tag=tag, origin_tag=origin
    )


@method_decorator(csrf_protect, name="dispatch")
class PublicEndpoint(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]


class Csrf(PublicEndpoint):
    @extend_schema(responses=Ok)
    def get(self, request):
        get_token(request)
        return Response({"ok": True})


class Session(APIView):
    @extend_schema(responses=Identity)
    def get(self, request):
        return Response(identity(request.user))


class Login(PublicEndpoint):
    @extend_schema(request=LoginInput, responses=Identity)
    def post(self, request):
        data = LoginInput(data=request.data)
        data.is_valid(raise_exception=True)
        attempt = limit(request, "login", data.validated_data["email"])
        user = authenticate(request, **data.validated_data)
        if user is None:
            record(request, "login.denied")
            raise AuthenticationFailed("Incorrect email or password.")
        result = identity(user)
        attempt.user = user
        attempt.action = "success"
        attempt.save(update_fields=["user", "action"])
        login(request._request, user)
        begin_session(request, user)
        record(request, "login.success", user, actor=user)
        return Response(result)

    def get_authenticate_header(self, request):
        return "Session"


class Logout(APIView):
    @extend_schema(request=None, responses=Ok)
    def post(self, request):
        record(request, "logout", request.user)
        logout(request._request)
        return Response({"ok": True})


def revoke(request, user, actor):
    user.auth_epoch = F("auth_epoch") + 1
    user.save(update_fields=["auth_epoch", "updated_at"])
    user.refresh_from_db()
    record(request, "sessions.revoked", user, actor=actor)


class Revoke(APIView):
    @extend_schema(request=None, responses=Ok)
    @transaction.atomic
    def post(self, request):
        revoke(request, request.user, request.user)
        logout(request._request)
        return Response({"ok": True})


class Forgot(PublicEndpoint):
    @extend_schema(request=EmailInput, responses=Ok)
    def post(self, request):
        data = EmailInput(data=request.data)
        data.is_valid(raise_exception=True)
        email = data.validated_data["email"]
        limit(request, "forgot", email, 3)
        user = User.objects.filter(email=email, is_active=True).first()
        if user and user.has_usable_password():
            token = default_token_generator.make_token(user)
            try:
                send_mail(
                    "Easy Inventory password reset",
                    f"Enter this single-use code on the Reset password screen within 30 minutes:\n{token}",
                    None,
                    [email],
                )
            except (SMTPException, OSError):
                # Mail transport errors can contain addresses or the original message.
                record(request, "password.delivery_failed")
        record(request, "password.reset_requested")
        return Response({"ok": True})


class Reset(PublicEndpoint):
    @extend_schema(request=ResetInput, responses=Ok)
    def post(self, request):
        data = ResetInput(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        limit(request, "reset", values["email"])
        with transaction.atomic():
            user = (
                User.objects.select_for_update()
                .filter(email=values["email"], is_active=True)
                .first()
            )
            if not user or not default_token_generator.check_token(user, values["token"]):
                raise serializers.ValidationError({"token": "Invalid or expired reset code."})
            check_password_policy(values["password"], user)
            user.set_password(values["password"])
            user.save()
            revoke(request, user, user)
            record(request, "password.reset", user, actor=user)
        return Response({"ok": True})


class Change(APIView):
    @extend_schema(request=ChangeInput, responses=Ok)
    def post(self, request):
        data = ChangeInput(data=request.data)
        data.is_valid(raise_exception=True)
        limit(request, "change", request.user.email)
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            if user.auth_epoch != request.user.auth_epoch or not user.is_active:
                raise AuthenticationFailed("Sign in again.")
            if not user.check_password(data.validated_data["old"]):
                raise serializers.ValidationError({"old": "Incorrect current password."})
            check_password_policy(data.validated_data["password"], user)
            user.set_password(data.validated_data["password"])
            user.save()
            revoke(request, user, user)
            update_session_auth_hash(request._request, user)
            begin_session(request, user)
            record(request, "password.changed", user)
        return Response({"ok": True})

import time

from django.conf import settings
from django.contrib.auth import logout
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed

from apps.audit.models import record


def begin_session(request, user):
    now = int(time.time())
    request.session.update({"issued": now, "seen": now, "epoch": user.auth_epoch})


class BrowserSession(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"

    def authenticate(self, request):
        result = super().authenticate(request)
        if not result:
            return None
        user, _ = result
        now = int(time.time())
        session = request.session
        if (
            session.get("epoch") != user.auth_epoch
            or now - session.get("issued", 0) >= settings.SESSION_COOKIE_AGE
            or now - session.get("seen", 0) >= settings.SESSION_IDLE_SECONDS
        ):
            record(request, "session.expired", user, actor=user)
            logout(request._request)
            raise AuthenticationFailed("Sign in again.")
        # Foreground register polling must not count as cashier activity.
        if request.path not in ("/api/v2/offline/status/", "/api/v2/offline/catalog/"):
            session["seen"] = now
        return result


class SessionScheme(OpenApiAuthenticationExtension):
    target_class = BrowserSession
    name = "session"

    def get_security_definition(self, auto_schema):
        return {"type": "apiKey", "in": "cookie", "name": "sessionid"}

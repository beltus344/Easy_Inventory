from django.urls import include, path

from apps.access import views as access
from apps.accounts import views as auth
from apps.business import views as business

foundation_urls = [
    path("api/v1/auth/csrf/", auth.Csrf.as_view()),
    path("api/v1/auth/session/", auth.Session.as_view()),
    path("api/v1/auth/login/", auth.Login.as_view()),
    path("api/v1/auth/logout/", auth.Logout.as_view()),
    path("api/v1/auth/forgot/", auth.Forgot.as_view()),
    path("api/v1/auth/reset/", auth.Reset.as_view()),
    path("api/v1/auth/change/", auth.Change.as_view()),
    path("api/v1/auth/revoke/", auth.Revoke.as_view()),
    path("api/v2/installation/status/", business.InstallationStatus.as_view()),
    path("api/v2/installation/claim/", business.ClaimInstallation.as_view()),
    path("api/v2/installation/complete/", business.CompleteInstallation.as_view()),
    path("api/v2/users/", access.Users.as_view()),
    path("api/v2/users/<uuid:id>/access/", access.ChangeAccess.as_view()),
    path("api/v2/roles/", access.Roles.as_view()),
    path("api/v2/permissions/", access.Permissions.as_view()),
    path("api/v2/branches/", business.Branches.as_view()),
    path("api/v2/warehouses/", business.Warehouses.as_view()),
]

urlpatterns = [*foundation_urls, path("api/v2/", include("config.resources"))]

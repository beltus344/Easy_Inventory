from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import ALLOWED_HOSTS, CSRF_TRUSTED_ORIGINS, DATABASES, DEBUG, EMAIL_BACKEND

if (
    DEBUG
    or any(not url.startswith("https://") for url in CSRF_TRUSTED_ORIGINS)
    or set(ALLOWED_HOSTS) & {"localhost", "127.0.0.1"}
    or EMAIL_BACKEND != "django.core.mail.backends.smtp.EmailBackend"
    or DATABASES["default"]["NAME"] != "easy_inventory"
):
    raise ImproperlyConfigured(
        "Production requires HTTPS, production hosts, private email delivery and a dedicated database."
    )
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000
# Restrict this to the application host until the domain owner approves a wider policy.
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_HSTS_PRELOAD = False

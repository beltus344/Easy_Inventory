from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import DATABASES, EMAIL_BACKEND, EMAIL_FILE_PATH

if EMAIL_BACKEND != "django.core.mail.backends.filebased.EmailBackend":
    raise ImproperlyConfigured("Use private file-based development email.")

# Restrict access to reset mail regardless of the developer's shell umask.
EMAIL_FILE_PATH.mkdir(mode=0o700, parents=True, exist_ok=True)
if EMAIL_FILE_PATH.stat().st_mode & 0o077:
    raise ImproperlyConfigured("Development mail directory must be private (0700).")

database = DATABASES["default"]
if (database["HOST"], database["PORT"], database["USER"], database["NAME"]) != (
    "127.0.0.1",
    5434,
    "easy_inventory_dev",
    "easy_inventory_dev",
):
    raise ImproperlyConfigured("Refusing an unexpected local database target.")

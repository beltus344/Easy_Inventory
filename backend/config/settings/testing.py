from .development import *  # noqa: F403

DATABASES["default"]["NAME"] = "test_easy_inventory_dev"  # noqa: F405
DEBUG = False
STATIC_URL = "/static/"
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"]

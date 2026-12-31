import os
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zoneinfo import ZoneInfo

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
PRODUCTION = os.environ.get("DJANGO_SETTINGS_MODULE") == "config.settings.production"
if not PRODUCTION:
    load_dotenv(BASE_DIR / ".env", interpolate=False)


def required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise ImproperlyConfigured(f"Configure {name}.")
    return value


SECRET_KEY = required("DJANGO_SECRET_KEY")
if len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 8 or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("Use a strong, private DJANGO_SECRET_KEY.")
debug = required("DJANGO_DEBUG").lower()
if debug not in ("true", "false"):
    raise ImproperlyConfigured("DJANGO_DEBUG must be true or false.")
DEBUG = debug == "true"
ALLOWED_HOSTS = [h.strip() for h in required("DJANGO_ALLOWED_HOSTS").split(",")]
if any(not h or "*" in h or h.startswith(".") or "/" in h for h in ALLOWED_HOSTS):
    raise ImproperlyConfigured("List exact allowed hosts.")
CSRF_TRUSTED_ORIGINS = [
    s.strip() for s in os.getenv("CSRF_TRUSTED_ORIGINS", "").split(",") if s.strip()
]
for origin in CSRF_TRUSTED_ORIGINS:
    url = urlsplit(origin)
    if (
        url.scheme not in ("http", "https")
        or not url.hostname
        or "*" in origin
        or url.username
        or url.path
        or url.query
        or url.fragment
    ):
        raise ImproperlyConfigured("Invalid CSRF origin.")

TIME_ZONE = required("APP_TIMEZONE")
ZoneInfo(TIME_ZONE)
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
AUTH_USER_MODEL = "accounts.User"
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "rest_framework",
    "drf_spectacular",
    "apps.accounts",
    "apps.business",
    "apps.access",
    "apps.audit",
    "apps.commands",
    "apps.products",
    "apps.customers",
    "apps.suppliers",
    "apps.accounting",
    "apps.billing",
    "apps.inventory",
    "apps.purchases",
    "apps.pos",
    "apps.sales",
    "apps.payments",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.http.request_context",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.BrowserSession"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PAGINATION_CLASS": "config.http.Pagination",
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "config.http.api_error",
    "PAGE_SIZE": 25,
}
SPECTACULAR_SETTINGS = {
    "TITLE": "Easy Inventory foundation",
    "VERSION": "0.14.5b",
    "ENUM_NAME_OVERRIDES": {
        "TenderMethod": ["Cash", "UPI", "Card"],
        "AccountKind": "apps.accounting.models.KINDS",
        "DocumentKind": "apps.business.models.DOCUMENT_KINDS",
    },
    "OAS_VERSION": "3.0.3",
    "COMPONENT_SPLIT_REQUEST": True,
    "COMPONENT_SPLIT_PATCH": False,
}
CSRF_FAILURE_VIEW = "config.http.csrf_failure"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
SESSION_COOKIE_AGE = int(os.getenv("SESSION_ABSOLUTE_SECONDS", "28800"))
SESSION_IDLE_SECONDS = int(os.getenv("SESSION_IDLE_SECONDS", "900"))
if not 0 < SESSION_IDLE_SECONDS <= SESSION_COOKIE_AGE:
    raise ImproperlyConfigured("Invalid session limits.")
PASSWORD_RESET_TIMEOUT = 1800
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation." + name}
    for name in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]
EMAIL_BACKEND = required("EMAIL_BACKEND")
EMAIL_FILE_PATH = BASE_DIR / ".secrets" / "mail"
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": required("LOG_LEVEL").upper()},
}
db = urlsplit(required("DATABASE_URL"))
if (
    db.scheme != "postgresql"
    or not db.username
    or not db.password
    or not db.hostname
    or not db.port
    or not db.path.strip("/")
    or db.query
    or db.fragment
    or db.password == "YOUR_PASSWORD"
):
    raise ImproperlyConfigured("Invalid DATABASE_URL. Use a PostgreSQL URL with an explicit port.")
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote(db.path[1:]),
        "HOST": db.hostname,
        "PORT": db.port,
        "USER": unquote(db.username),
        "PASSWORD": unquote(db.password),
        "OPTIONS": {"connect_timeout": 5},
    }
}

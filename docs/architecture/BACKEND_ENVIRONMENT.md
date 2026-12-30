# Proposed server configuration

Names only. No backend environment file, live values, credentials or external services are needed during this phase. Keep [frontend public settings](../../frontend/.env.example) separate. Never prefix server secrets with VITE_. Use a private, ignored local override later and per-environment Coolify secrets injected at runtime. Do not bake secrets into images or logs.

```dotenv
DJANGO_SETTINGS_MODULE=
DJANGO_SECRET_KEY=
DJANGO_DEBUG=
DJANGO_ALLOWED_HOSTS=
DATABASE_URL=
REDIS_URL=
CELERY_BROKER_URL=
CELERY_RESULT_BACKEND=
CSRF_TRUSTED_ORIGINS=
CORS_ALLOWED_ORIGINS=
APP_TIMEZONE=
EMAIL_BACKEND=
EMAIL_HOST=
EMAIL_PORT=
EMAIL_USE_TLS=
EMAIL_HOST_USER=
EMAIL_HOST_PASSWORD=
DEFAULT_FROM_EMAIL=
MEDIA_ROOT=
MEDIA_URL=
LOG_LEVEL=
LOG_FORMAT=
```

|Setting|Future local integration|Staging and Coolify production|
|---|---|---|
|DJANGO_SETTINGS_MODULE|config.settings.development or isolated testing|config.settings.production with separate secret sets|
|DJANGO_SECRET_KEY|Private random key unique to the developer|Protected per environment, rotate with tested session invalidation|
|DJANGO_DEBUG|Explicit boolean, development only|False, refuse debug startup|
|DJANGO_ALLOWED_HOSTS|Allowlisted loopback host names|Exact expected hosts, no scheme or wildcard|
|DATABASE_URL|Dedicated local PostgreSQL connection, separate test DB|Private network service, least-privilege runtime role. Inject migration credentials only into a controlled release job.|
|REDIS_URL|Optional isolated cache/throttle endpoint|Private authenticated cache service with explicit limits|
|CELERY_BROKER_URL|Private local broker for worker testing|Private broker credentials separate from cache|
|CELERY_RESULT_BACKEND|Unset unless a specific workflow needs transient results|Prefer unset. Authoritative job status stays in PostgreSQL.|
|CSRF_TRUSTED_ORIGINS|Explicit development origin if needed|Exact HTTPS origins only, empty if no additional trust required|
|CORS_ALLOWED_ORIGINS|Empty behind a same-origin proxy, otherwise explicit local origin|Empty by default, approve each exception with credential policy|
|APP_TIMEZONE|Asia/Kolkata for business date tests|Match installation timezone, UTC storage and scheduler instants|
|EMAIL_BACKEND|Console with synthetic test messages or in-memory tests|Approved SMTP adapter or disabled with supervised recovery|
|EMAIL_HOST, EMAIL_PORT|Address and integer port of optional local mail catcher|Approved relay host and port when enabled|
|EMAIL_USE_TLS|Boolean transport setting for test relay|Require protected authenticated transport for real mail|
|EMAIL_HOST_USER, EMAIL_HOST_PASSWORD|Unset for isolated mail tests|Private relay identity and secret if required|
|DEFAULT_FROM_EMAIL|Test sender only|Verified business sender|
|MEDIA_ROOT|Private local data directory outside Git|Persistent restricted media volume shared with authorized workers|
|MEDIA_URL|Protected local media route|Authenticated route prefix, no public invoice bucket|
|LOG_LEVEL|Developer verbosity without sensitive fields|INFO baseline with alerts and retention|
|LOG_FORMAT|Readable local logs|Structured machine-readable events with request IDs|

Parse booleans strictly, validate comma-separated lists, connection schemes, ports, writable storage and required settings by process. Fail closed on missing keys, wildcard production hosts, unsafe origins, missing broker for workers or invalid timezone. Redact entire connection URLs and credentials from exceptions and telemetry. Separate backup encryption and bridge identity from web settings. Review required versions and build-time flags at implementation approval.

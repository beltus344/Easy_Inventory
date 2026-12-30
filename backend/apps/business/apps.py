from django.apps import AppConfig
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db.backends.signals import connection_created


def verify_postgres(sender, connection, **kwargs):
    # Run before Django can migrate or query a different local cluster.
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT current_database(), current_user, host(inet_server_addr()), inet_server_port(),
                   current_setting('server_version_num')::int, current_setting('server_encoding'),
                   rolsuper, rolcreatedb, rolcreaterole
            FROM pg_roles WHERE rolname = current_user
        """)
        name, user, host, port, version, encoding, *privileges = cursor.fetchone()
    expected = settings.DATABASES["default"]
    if (
        name != expected["NAME"]
        or user != expected["USER"]
        or encoding != "UTF8"
        or not 160016 <= version < 170000
        or any(privileges)
        or (not settings.PRODUCTION and (host, port) != ("127.0.0.1", 5434))
    ):
        connection.close()
        raise ImproperlyConfigured("Unexpected PostgreSQL target or application privileges.")


class BusinessConfig(AppConfig):
    name = "apps.business"

    def ready(self):
        connection_created.connect(verify_postgres)

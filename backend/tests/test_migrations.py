from uuid import uuid4

import pytest
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("upgrade", [False, True])
def test_catalog_migrations(upgrade):
    assert connection.settings_dict["NAME"] == "test_easy_inventory_dev"
    schema = "verify_" + uuid4().hex
    with transaction.atomic(), connection.cursor() as cursor:
        # A rollback removes only this private schema. No operation targets the normal search path.
        cursor.execute(f'CREATE SCHEMA "{schema}"')
        cursor.execute(f'SET LOCAL search_path TO "{schema}"')
        executor = MigrationExecutor(connection)
        assert not executor.recorder.has_table()
        foundation = [
            ("accounts", "0002_roles"),
            ("access", "0003_scope"),
            ("audit", "0001_initial"),
            ("business", "0002_location_integrity"),
            ("sessions", "0001_initial"),
        ]
        if upgrade:
            apps = executor.migrate(foundation).apps
            assert len(connection.introspection.table_names()) == 22
            user = apps.get_model("accounts", "User").objects.create(
                email="preserved@example.invalid", display_name="Prior user", password="!"
            )
            user.groups.add(apps.get_model("auth", "Group").objects.get(name="Manager"))
            cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
            executor = MigrationExecutor(connection)
        catalog = [
            ("accounts", "0004_master_grants"),
            ("access", "0003_scope"),
            ("audit", "0002_auditevent_command"),
            ("business", "0002_location_integrity"),
            ("sessions", "0001_initial"),
            ("commands", "0001_initial"),
            ("customers", "0001_initial"),
            ("suppliers", "0001_initial"),
            ("products", "0002_reference_data"),
        ]
        if upgrade:
            apps = executor.migrate(catalog).apps
            assert len(connection.introspection.table_names()) == 38
            party = apps.get_model("customers", "Party").objects.create(
                name="Local", phone="9000000000"
            )
            apps.get_model("customers", "Customer").objects.create(party=party, code="C1")
            apps.get_model("suppliers", "Supplier").objects.create(party=party, code="S1")
            product = apps.get_model("products", "Product").objects.create(name="Existing")
            apps.get_model("products", "SKU").objects.create(
                product=product,
                code="A1",
                base_unit=apps.get_model("products", "Unit").objects.get(code="pcs"),
            )
            executor = MigrationExecutor(connection)
        apps = executor.migrate(executor.loader.graph.leaf_nodes()).apps
        assert len(connection.introspection.table_names()) == 47
        assert (
            apps.get_model("auth", "Group")
            .objects.get(name="Business Owner")
            .permissions.filter(codename="period_write")
            .exists()
        )
        assert apps.get_model("products", "Unit").objects.filter(code="pcs").exists()
        if upgrade:
            current = apps.get_model("accounts", "User").objects.get(pk=user.pk)
            assert current.groups.get().name == "Manager"
            assert current.groups.get().permissions.filter(codename="catalog_read").exists()
            assert (
                apps.get_model("products", "SKU").objects.get(code="A1").product.name == "Existing"
            )
            for app, model in [("customers", "Customer"), ("suppliers", "Supplier")]:
                assert apps.get_model(app, model).objects.get().party_id == party.pk
            executor = MigrationExecutor(connection)
            executor.migrate([*catalog, ("billing", None), ("accounting", None)])
            assert len(connection.introspection.table_names()) == 38
            assert apps.get_model("products", "SKU").objects.filter(code="A1").exists()
            executor = MigrationExecutor(connection)
            executor.migrate(
                [
                    *foundation,
                    ("commands", None),
                    ("products", None),
                    ("customers", None),
                    ("suppliers", None),
                ]
            )
            assert len(connection.introspection.table_names()) == 22
            assert current.groups.get().name == "Manager"
        transaction.set_rollback(True)

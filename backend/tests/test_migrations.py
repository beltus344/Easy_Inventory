from uuid import uuid4

import pytest
from django.db import connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone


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
        drafts = [target for target in catalog if target[0] not in ("accounts", "business")] + [
            ("accounts", "0006_finance_grants"),
            ("business", "0003_documentpolicy_numberseries"),
            ("accounting", "0004_chart_guards"),
            ("billing", "0002_integrity"),
        ]
        if upgrade:
            executor.migrate(drafts)
            assert len(connection.introspection.table_names()) == 47
            executor = MigrationExecutor(connection)
        if upgrade:
            old = executor.migrate(
                [
                    ("inventory", "0003_seal_effects"),
                    ("accounts", "0008_stock_grants"),
                    ("sessions", "0001_initial"),
                    ("access", "0003_scope"),
                ]
            ).apps
            assert len(connection.introspection.table_names()) == 57
            now = timezone.now()
            company = old.get_model("business", "Installation").objects.create(
                activation_digest="fixture", expires_at=now
            )
            sites = []
            for code in ["ORIGIN", "TARGET"]:
                branch = old.get_model("business", "Branch").objects.create(
                    installation_id=company.pk, code=code
                )
                sites.append(
                    old.get_model("business", "Site").objects.create(branch=branch, code=code)
                )
            bucket = old.get_model("inventory", "Balance").objects.create(
                site_id=sites[0].pk,
                sku_id=old.get_model("products", "SKU").objects.get(code="A1").pk,
                condition="sellable",
            )

            def submission(operation):
                return old.get_model("commands", "Command").objects.create(
                    id=uuid4(),
                    actor_id=user.pk,
                    installation_id=company.pk,
                    operation=operation,
                    required_actions=[],
                    result={},
                    state="saved",
                    http_status=201,
                    created_at=now,
                    completed_at=now,
                    business_date=now.date(),
                    site_id=sites[0].pk,
                    branch_id=sites[0].branch_id,
                )

            legacy = old.get_model("inventory", "Transfer").objects.create(
                source_id=bucket.pk,
                destination_id=sites[1].pk,
                submitted_id=submission("stock.transfer.request").pk,
                expected_version=1,
                requested=3,
            )
            count = old.get_model("inventory", "StockCount").objects.create(
                balance_id=bucket.pk,
                expected_version=1,
                expected=0,
                observed=4,
                submitted_id=submission("stock.count").pk,
            )
            executor = MigrationExecutor(connection)
        baseline = [
            *drafts,
            ("inventory", "0005_document_guards"),
            ("accounts", "0008_stock_grants"),
        ]
        baseline.remove(("accounts", "0006_finance_grants"))
        baseline.remove(("commands", "0001_initial"))
        if upgrade:
            executor.migrate(baseline)
            assert len(connection.introspection.table_names()) == 61
            executor = MigrationExecutor(connection)
        if upgrade:
            executor.migrate([("payments", "0004_seal_register")])
            assert len(connection.introspection.table_names()) == 73
            executor = MigrationExecutor(connection)
            executor.migrate(
                [("pos", "0002_checkoutattempt"), ("payments", "0005_refundobligation")]
            )
            assert len(connection.introspection.table_names()) == 75
            executor = MigrationExecutor(connection)
        apps = executor.migrate(executor.loader.graph.leaf_nodes()).apps
        assert len(connection.introspection.table_names()) == 78
        assert not apps.get_model("pos", "OfflineGrant").objects.exists()
        assert (
            apps.get_model("auth", "Group")
            .objects.get(name="Cashier")
            .permissions.filter(codename="pos_checkout")
            .exists()
        )
        assert not apps.get_model("products", "SKU").objects.filter(non_taxable=True).exists()
        if upgrade:
            upgraded = apps.get_model("inventory", "Transfer").objects.get(pk=legacy.pk)
            assert (
                upgraded.position == 1
                and upgraded.requested == 3
                and upgraded.submitted_id == legacy.submitted_id
            )
            assert apps.get_model("inventory", "StockCount").objects.get(pk=count.pk).observed == 4
        assert (
            apps.get_model("auth", "Group")
            .objects.get(name="Manager")
            .permissions.filter(codename="transfer_approve")
            .exists()
        )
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
            executor.migrate([*baseline, ("payments", None), ("sales", None), ("pos", None)])
            assert len(connection.introspection.table_names()) == 61
            executor = MigrationExecutor(connection)
            executor.migrate([*drafts, ("inventory", None), ("purchases", None)])
            assert len(connection.introspection.table_names()) == 47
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

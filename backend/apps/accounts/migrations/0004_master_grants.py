from django.db import migrations

READ = {"catalog_read", "command_read"}
STOCK = READ | {"catalog_write", "cost_read", "catalog_export"}
BUY = {"supplier_read", "supplier_write"}
SELL = {"customer_read", "customer_write"}
MANAGE = STOCK | BUY | SELL | {"catalog_archive", "price_write", "catalog_import"}
GRANTS = {
    "Super Admin": MANAGE | {"master_audit"},
    "Business Owner": MANAGE | {"master_audit"},
    "Business Admin": MANAGE | {"master_audit"},
    "Manager": MANAGE,
    "Inventory Manager": STOCK | BUY,
    "Accountant": READ | BUY | SELL | {"cost_read"},
    "Cashier": READ | SELL,
}


def seed(apps, schema_editor):
    group = apps.get_model("auth", "Group")
    permission = apps.get_model("auth", "Permission")
    user = apps.get_model("accounts", "User")
    content = apps.get_model("contenttypes", "ContentType").objects.get(
        app_label="accounts", model="user"
    )
    descriptions = dict(user._meta.permissions)
    for name, codes in GRANTS.items():
        role, _ = group.objects.get_or_create(name=name)
        for code in sorted(codes):
            perm, _ = permission.objects.get_or_create(
                content_type=content, codename=code, defaults={"name": descriptions[code]}
            )
            role.permissions.add(perm)


def undo(apps, schema_editor):
    group = apps.get_model("auth", "Group")
    for name, codes in GRANTS.items():
        role = group.objects.get(name=name)
        role.permissions.remove(
            *role.permissions.filter(codename__in=codes, content_type__app_label="accounts")
        )


class Migration(migrations.Migration):
    dependencies = [("accounts", "0003_alter_user_options")]
    operations = [migrations.RunPython(seed, undo)]

from django.db import migrations

READ = {"stock_read", "purchase_read"}
OPERATIONS = READ | {
    "stock_adjust",
    "stock_count",
    "transfer_request",
    "transfer_receive",
    "purchase_submit",
    "purchase_receive",
}
MANAGE = OPERATIONS | {"stock_reconcile", "stock_dispose", "transfer_approve", "purchase_approve"}
GRANTS = {
    "Super Admin": MANAGE,
    "Business Owner": MANAGE,
    "Business Admin": MANAGE,
    "Manager": MANAGE,
    "Inventory Manager": OPERATIONS,
    "Accountant": READ,
}


def seed(apps, schema_editor):
    groups = apps.get_model("auth", "Group")
    permissions = apps.get_model("auth", "Permission")
    content = apps.get_model("contenttypes", "ContentType").objects.get(
        app_label="accounts", model="user"
    )
    labels = dict(apps.get_model("accounts", "User")._meta.permissions)
    for role, actions in GRANTS.items():
        group, _ = groups.objects.get_or_create(name=role)
        for action in sorted(actions):
            permission, _ = permissions.objects.get_or_create(
                content_type=content, codename=action, defaults={"name": labels[action]}
            )
            group.permissions.add(permission)


def undo(apps, schema_editor):
    for role, actions in GRANTS.items():
        group = apps.get_model("auth", "Group").objects.get(name=role)
        group.permissions.remove(
            *group.permissions.filter(content_type__app_label="accounts", codename__in=actions)
        )


class Migration(migrations.Migration):
    dependencies = [("accounts", "0007_alter_user_options")]
    operations = [migrations.RunPython(seed, undo)]

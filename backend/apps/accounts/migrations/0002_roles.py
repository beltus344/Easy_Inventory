from django.db import migrations

STAFF = ["use_dashboard", "select_location"]
MANAGEMENT = [*STAFF, "view_user", "add_user", "manage_access"]
ROLES = {
    "Super Admin": MANAGEMENT,
    "Business Owner": MANAGEMENT,
    "Business Admin": MANAGEMENT,
    "Manager": STAFF,
    "Accountant": STAFF,
    "Inventory Manager": STAFF,
    "Cashier": STAFF,
    "Employee": ["self_service"],
}


def seed(apps, schema_editor):
    group = apps.get_model("auth", "Group")
    permission = apps.get_model("auth", "Permission")
    content, _ = apps.get_model("contenttypes", "ContentType").objects.get_or_create(
        app_label="accounts", model="user"
    )
    for name, codes in ROLES.items():
        role, _ = group.objects.get_or_create(name=name)
        for code in codes:
            perm, _ = permission.objects.get_or_create(
                content_type=content, codename=code,
                defaults={"name": code.replace("_", " ").capitalize()},
            )
            role.permissions.add(perm)


class Migration(migrations.Migration):
    dependencies = [("accounts", "0001_initial"), ("auth", "0012_alter_user_first_name_max_length")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]

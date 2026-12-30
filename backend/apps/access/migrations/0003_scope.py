from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("access", "0002_initial"), ("business", "0002_location_integrity")]

    operations = [
        migrations.RunSQL(
            """
            ALTER TABLE access_warehouseaccess ADD CONSTRAINT grant_warehouse_branch
              FOREIGN KEY (warehouse_id, branch_id) REFERENCES business_warehouse(id, branch_id),
              ADD CONSTRAINT grant_parent
              FOREIGN KEY (user_id, branch_id) REFERENCES access_branchaccess(user_id, branch_id);
            """,
            """
            ALTER TABLE access_warehouseaccess DROP CONSTRAINT grant_parent,
              DROP CONSTRAINT grant_warehouse_branch;
            """,
        )
    ]

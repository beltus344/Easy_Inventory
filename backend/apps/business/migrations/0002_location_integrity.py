from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("business", "0001_initial")]

    # A normal FK cannot ensure that two references belong to the same branch.
    operations = [
        migrations.RunSQL(
            """
            ALTER TABLE business_site ADD CONSTRAINT site_warehouse_branch
              FOREIGN KEY (warehouse_id,branch_id) REFERENCES business_warehouse(id,branch_id);
            ALTER TABLE business_terminalsite ADD CONSTRAINT pairing_terminal_branch
              FOREIGN KEY (terminal_id,branch_id) REFERENCES business_terminal(id,branch_id);
            ALTER TABLE business_terminalsite ADD CONSTRAINT pairing_site_branch
              FOREIGN KEY (site_id,branch_id) REFERENCES business_site(id,branch_id);
            """,
            """
            ALTER TABLE business_terminalsite DROP CONSTRAINT pairing_site_branch,
              DROP CONSTRAINT pairing_terminal_branch;
            ALTER TABLE business_site DROP CONSTRAINT site_warehouse_branch;
            """,
        ),
    ]

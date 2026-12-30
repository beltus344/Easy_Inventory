from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0004_master_grants'),
    ]

    operations = [
        migrations.AlterModelOptions(
            name='user',
            options={'permissions': [('manage_access', 'Manage delegated users and locations'), ('use_dashboard', 'View business home'), ('self_service', 'View own employee home'), ('select_location', 'Select assigned locations'), ('catalog_read', 'View catalog'), ('catalog_write', 'Create and edit catalog records'), ('catalog_archive', 'Archive catalog records'), ('price_write', 'Set catalog prices'), ('cost_read', 'View purchase price references'), ('catalog_import', 'Import catalog records'), ('catalog_export', 'Export catalog records'), ('customer_read', 'View customers'), ('customer_write', 'Manage customers'), ('supplier_read', 'View suppliers'), ('supplier_write', 'Manage suppliers'), ('command_read', 'Review own command outcomes'), ('master_audit', 'Review master data audit'), ('chart_read', 'Read the chart of accounts'), ('chart_write', 'Manage the chart of accounts'), ('period_read', 'View financial years and periods'), ('period_write', 'Create and close accounting periods'), ('journal_read', 'View branch journal drafts'), ('journal_write', 'Prepare branch journal drafts'), ('document_read', 'View branch billing drafts'), ('document_write', 'Prepare branch billing drafts'), ('document_settings', 'Manage document presentation'), ('series_manage', 'Configure inactive number series'), ('finance_audit', 'Review financial configuration and draft events'), ('terminal_context', 'Use authorized terminal context')]},
        ),
    ]

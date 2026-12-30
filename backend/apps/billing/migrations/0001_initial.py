import django.db.models.deletion
import django.db.models.expressions
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('business', '0003_documentpolicy_numberseries'),
        ('customers', '0001_initial'),
        ('products', '0002_reference_data'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Document',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('date', models.DateField()),
                ('kind', models.CharField(max_length=16)),
                ('party_role', models.CharField(blank=True, max_length=8)),
                ('reference', models.CharField(max_length=80)),
                ('currency', models.CharField(default='INR', max_length=3)),
                ('state', models.CharField(default='draft', max_length=10)),
                ('version', models.PositiveBigIntegerField(default=1)),
                ('sequence', models.PositiveBigIntegerField(null=True)),
                ('number', models.CharField(blank=True, max_length=48)),
                ('finalized_at', models.DateTimeField(null=True)),
                ('gross', models.PositiveBigIntegerField()),
                ('discount', models.PositiveBigIntegerField()),
                ('tax', models.PositiveBigIntegerField(null=True)),
                ('taxable', models.PositiveBigIntegerField(null=True)),
                ('total', models.PositiveBigIntegerField(null=True)),
                ('actor', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
                ('branch', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.branch')),
                ('installation', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.installation')),
                ('original', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='billing.document')),
                ('party', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='customers.party')),
                ('registration', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='business.registration')),
                ('series', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='business.numberseries')),
                ('year', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.fiscalyear')),
            ],
            options={
                'ordering': ['-date', 'pk'],
            },
        ),
        migrations.CreateModel(
            name='DocumentLine',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('line_no', models.PositiveSmallIntegerField()),
                ('quantity', models.DecimalField(decimal_places=6, max_digits=20)),
                ('rate', models.DecimalField(decimal_places=8, max_digits=24)),
                ('gross', models.PositiveBigIntegerField()),
                ('discount', models.PositiveBigIntegerField()),
                ('tax', models.PositiveBigIntegerField(null=True)),
                ('facts', models.JSONField()),
                ('document', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='lines', to='billing.document')),
                ('sku', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='products.sku')),
                ('unit', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='products.unit')),
            ],
            options={
                'ordering': ['line_no'],
            },
        ),
        migrations.CreateModel(
            name='Snapshot',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('format_version', models.PositiveSmallIntegerField(default=1)),
                ('body', models.JSONField()),
                ('content_hash', models.CharField(max_length=64)),
                ('document', models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, to='billing.document')),
            ],
            options={
                'abstract': False,
            },
        ),
        migrations.AddIndex(
            model_name='document',
            index=models.Index(fields=['branch', 'date', 'kind'], name='billing_doc_branch__3e3a6f_idx'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.UniqueConstraint(fields=('series', 'sequence'), name='series_ordinal'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.UniqueConstraint(fields=('series', 'number'), name='series_number'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.CheckConstraint(condition=models.Q(('currency', 'INR'), ('gross__gte', models.F('discount')), ('kind__in', ('invoice', 'quotation', 'proforma', 'credit_note', 'debit_note', 'receipt', 'challan')), models.Q(('original', models.F('id')), _negated=True)), name='document_identity'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('party', None), ('party_role', '')), models.Q(('party__isnull', False), ('party_role__in', ('customer', 'supplier'))), _connector='OR'), name='document_party'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('tax', None), ('taxable', None), ('total', None)), models.Q(('tax__isnull', False), ('taxable__isnull', False), ('total', django.db.models.expressions.CombinedExpression(models.F('taxable'), '+', models.F('tax'))), ('total__isnull', False)), _connector='OR'), name='document_totals'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('finalized_at', None), ('number', ''), ('sequence', None), ('series', None), ('state', 'draft')), models.Q(('finalized_at__isnull', False), ('sequence__gt', 0), ('sequence__isnull', False), ('series__isnull', False), ('state', 'finalized'), models.Q(('number', ''), _negated=True)), _connector='OR'), name='document_number_state'),
        ),
        migrations.AddConstraint(
            model_name='document',
            constraint=models.CheckConstraint(condition=models.Q(('state', 'draft')), name='document_issue_disabled'),
        ),
        migrations.AddConstraint(
            model_name='documentline',
            constraint=models.UniqueConstraint(fields=('document', 'line_no'), name='document_ordinal'),
        ),
        migrations.AddConstraint(
            model_name='documentline',
            constraint=models.CheckConstraint(condition=models.Q(('gross', django.db.models.expressions.CombinedExpression(models.F('quantity'), '*', models.F('rate'))), ('gross__gte', models.F('discount')), ('line_no__gt', 0), ('quantity__gt', 0), ('rate__gte', 0)), name='document_line_values'),
        ),
    ]

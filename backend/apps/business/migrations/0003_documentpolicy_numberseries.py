import django.db.models.deletion
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('business', '0002_location_integrity'),
    ]

    operations = [
        migrations.CreateModel(
            name='DocumentPolicy',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('kind', models.CharField(max_length=16)),
                ('paper', models.CharField(max_length=2)),
                ('thermal', models.CharField(max_length=4)),
                ('footer', models.CharField(blank=True, max_length=300)),
                ('version', models.PositiveBigIntegerField(default=1)),
                ('installation', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.installation')),
            ],
            options={
                'ordering': ['kind'],
                'constraints': [models.UniqueConstraint(fields=('installation', 'kind'), name='document_template'), models.CheckConstraint(condition=models.Q(('kind__in', ('invoice', 'quotation', 'proforma', 'credit_note', 'debit_note', 'receipt', 'challan')), ('paper__in', ['A4', 'A5']), ('thermal__in', ['58mm', '80mm'])), name='document_layout')],
            },
        ),
        migrations.CreateModel(
            name='NumberSeries',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('kind', models.CharField(max_length=16)),
                ('prefix', models.CharField(max_length=20)),
                ('next_value', models.PositiveBigIntegerField(default=1, editable=False)),
                ('version', models.PositiveBigIntegerField(default=1)),
                ('registration', models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='business.registration')),
                ('year', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.fiscalyear')),
            ],
            options={
                'ordering': ['prefix', 'pk'],
                'constraints': [models.UniqueConstraint(fields=('year', 'registration', 'kind'), name='one_series_per_scope', nulls_distinct=False), models.UniqueConstraint(fields=('year', 'registration', 'prefix'), name='unique_scope_prefix', nulls_distinct=False), models.CheckConstraint(condition=models.Q(('kind__in', ('invoice', 'quotation', 'proforma', 'credit_note', 'debit_note', 'receipt', 'challan')), ('next_value__gt', 0), ('prefix__regex', '^[A-Z0-9_-]+$')), name='series_identity')],
            },
        ),
    ]

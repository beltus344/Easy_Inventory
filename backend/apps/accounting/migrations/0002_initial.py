import django.contrib.postgres.constraints
import django.contrib.postgres.fields.ranges
import django.db.models.deletion
import django.db.models.functions.text
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ('accounting', '0001_initial'),
        ('billing', '0001_initial'),
        ('business', '0003_documentpolicy_numberseries'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='journal',
            name='source',
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to='billing.document'),
        ),
        migrations.AddField(
            model_name='journalline',
            name='account',
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='accounting.account'),
        ),
        migrations.AddField(
            model_name='journalline',
            name='journal',
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='lines', to='accounting.journal'),
        ),
        migrations.AddField(
            model_name='period',
            name='closed_by',
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name='period',
            name='year',
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='business.fiscalyear'),
        ),
        migrations.AddField(
            model_name='journal',
            name='period',
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to='accounting.period'),
        ),
        migrations.AddConstraint(
            model_name='account',
            constraint=models.CheckConstraint(condition=models.Q(('kind__in', ('asset', 'liability', 'equity', 'income', 'expense')), models.Q(('parent', models.F('id')), _negated=True)), name='account_kind_parent'),
        ),
        migrations.AddConstraint(
            model_name='account',
            constraint=models.CheckConstraint(condition=models.Q(('code', django.db.models.functions.text.Upper(django.db.models.functions.text.Trim('code'))), models.Q(('code', ''), _negated=True), models.Q(('name', ''), _negated=True)), name='account_identity'),
        ),
        migrations.AddConstraint(
            model_name='journalline',
            constraint=models.UniqueConstraint(fields=('journal', 'line_no'), name='journal_ordinal'),
        ),
        migrations.AddConstraint(
            model_name='journalline',
            constraint=models.CheckConstraint(condition=models.Q(('amount__gt', 0), ('amount__lte', 9007199254740991), ('line_no__gt', 0), ('side__in', ['debit', 'credit'])), name='journal_amount'),
        ),
        migrations.AddConstraint(
            model_name='period',
            constraint=models.CheckConstraint(condition=models.Q(('ends__gt', models.F('starts'))), name='positive_period'),
        ),
        migrations.AddConstraint(
            model_name='period',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('closed_at', None), ('closed_by', None), ('reason', ''), ('state', 'open')), models.Q(('closed_at__isnull', False), ('closed_by__isnull', False), ('state', 'closed'), models.Q(('reason', ''), _negated=True)), _connector='OR'), name='period_closure'),
        ),
        migrations.AddConstraint(
            model_name='period',
            constraint=django.contrib.postgres.constraints.ExclusionConstraint(expressions=[(models.Func('starts', 'ends', function='DATERANGE', output_field=django.contrib.postgres.fields.ranges.DateRangeField()), '&&')], name='period_overlap'),
        ),
        migrations.AddIndex(
            model_name='journal',
            index=models.Index(fields=['branch', 'date'], name='accounting__branch__8e50b8_idx'),
        ),
        migrations.AddIndex(
            model_name='journal',
            index=models.Index(fields=['period', 'date'], name='accounting__period__0b4114_idx'),
        ),
        migrations.AddConstraint(
            model_name='journal',
            constraint=models.CheckConstraint(condition=models.Q(('currency', 'INR'), models.Q(('reverses', models.F('id')), _negated=True)), name='journal_identity'),
        ),
        migrations.AddConstraint(
            model_name='journal',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('posted_at', None), ('reverses', None), ('state', 'draft')), models.Q(('posted_at__isnull', False), ('state', 'posted')), _connector='OR'), name='journal_state'),
        ),
        migrations.AddConstraint(
            model_name='journal',
            constraint=models.CheckConstraint(condition=models.Q(('state', 'draft')), name='journal_posting_disabled'),
        ),
    ]

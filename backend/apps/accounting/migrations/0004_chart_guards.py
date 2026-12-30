from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("accounting", "0003_integrity")]
    operations = [
        migrations.RunSQL(
            """
CREATE FUNCTION guard_chart() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('finance:chart',0));
  IF NEW.parent_id IS NOT NULL AND NEW.active AND NOT EXISTS (
      SELECT FROM accounting_account
      WHERE id=NEW.parent_id AND active AND NOT posting AND kind=NEW.kind
  ) THEN
    RAISE EXCEPTION 'Invalid account group' USING ERRCODE='23514';
  END IF;
  IF EXISTS (
      WITH RECURSIVE parents AS (
        SELECT id,parent_id FROM accounting_account WHERE id=NEW.parent_id
        UNION
        SELECT a.id,a.parent_id FROM accounting_account a JOIN parents p ON a.id=p.parent_id
      )
      SELECT FROM parents WHERE id=NEW.id
  ) OR EXISTS (
      SELECT FROM accounting_account WHERE parent_id=NEW.id AND active
      AND (NOT NEW.active OR NEW.posting OR kind<>NEW.kind)
  ) THEN
    RAISE EXCEPTION 'Invalid account hierarchy' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND (NEW.kind,NEW.posting,NEW.controlled,NEW.active)
      IS DISTINCT FROM (OLD.kind,OLD.posting,OLD.controlled,OLD.active)
      AND EXISTS (SELECT FROM accounting_journalline WHERE account_id=NEW.id) THEN
    RAISE EXCEPTION 'Referenced account must retain its meaning' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER chart_hierarchy BEFORE INSERT OR UPDATE ON accounting_account
FOR EACH ROW EXECUTE FUNCTION guard_chart();

CREATE FUNCTION preserve_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Closed periods must be retained' USING ERRCODE='23514';
END $$;
CREATE TRIGGER period_retention BEFORE DELETE ON accounting_period
FOR EACH ROW WHEN (OLD.state='closed') EXECUTE FUNCTION preserve_period();
""",
            """
DROP TRIGGER period_retention ON accounting_period;
DROP FUNCTION preserve_period();
DROP TRIGGER chart_hierarchy ON accounting_account;
DROP FUNCTION guard_chart();
""",
        )
    ]

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("accounting", "0002_initial")]
    operations = [
        migrations.RunSQL(
            """
CREATE FUNCTION verify_book_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.state = 'closed' OR
      (OLD.starts,OLD.ends,OLD.year_id) IS DISTINCT FROM (NEW.starts,NEW.ends,NEW.year_id)) THEN
    RAISE EXCEPTION 'Period boundaries and closed periods are immutable' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT FROM business_fiscalyear WHERE id=NEW.year_id
      AND starts<=NEW.starts AND ends>=NEW.ends FOR SHARE) THEN
    RAISE EXCEPTION 'Period outside fiscal year' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER book_period BEFORE INSERT OR UPDATE ON accounting_period
FOR EACH ROW EXECUTE FUNCTION verify_book_period();

CREATE FUNCTION verify_journal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.state='posted' THEN
    RAISE EXCEPTION 'Posted journals are immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NOT EXISTS (SELECT FROM accounting_period WHERE id=NEW.period_id AND state='open'
        AND starts<=NEW.date AND ends>NEW.date FOR SHARE) THEN
    RAISE EXCEPTION 'Journal outside an open period' USING ERRCODE='23514';
  END IF;
  IF NEW.state='posted' AND (TG_OP='INSERT' OR NOT EXISTS (
      SELECT FROM accounting_journalline l JOIN accounting_account a ON l.account_id=a.id
      WHERE l.journal_id=NEW.id GROUP BY l.journal_id
      HAVING count(DISTINCT account_id)>=2 AND bool_and(a.active AND a.posting AND NOT a.controlled)
        AND sum(CASE WHEN side='debit' THEN amount ELSE -amount END)=0)) THEN
    RAISE EXCEPTION 'Invalid or unbalanced journal' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER book_journal BEFORE INSERT OR UPDATE OR DELETE ON accounting_journal
FOR EACH ROW EXECUTE FUNCTION verify_journal();

CREATE FUNCTION guard_journal_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent uuid;
BEGIN
  IF TG_OP='UPDATE' AND OLD.journal_id<>NEW.journal_id THEN
    RAISE EXCEPTION 'Cannot move journal lines' USING ERRCODE='23514';
  END IF;
  parent := CASE WHEN TG_OP='DELETE' THEN OLD.journal_id ELSE NEW.journal_id END;
  IF NOT EXISTS (SELECT FROM accounting_journal j JOIN accounting_period p ON p.id=j.period_id
        WHERE j.id=parent AND j.state='draft' AND p.state='open' FOR UPDATE OF j FOR SHARE OF p) THEN
    RAISE EXCEPTION 'Journal lines are locked' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER book_line BEFORE INSERT OR UPDATE OR DELETE ON accounting_journalline
FOR EACH ROW EXECUTE FUNCTION guard_journal_line();
""",
            """
DROP TRIGGER book_line ON accounting_journalline;
DROP FUNCTION guard_journal_line();
DROP TRIGGER book_journal ON accounting_journal;
DROP FUNCTION verify_journal();
DROP TRIGGER book_period ON accounting_period;
DROP FUNCTION verify_book_period();
""",
        )
    ]

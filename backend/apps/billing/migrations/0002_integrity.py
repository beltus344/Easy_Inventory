from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("billing", "0001_initial")]
    operations = [
        migrations.RunSQL(
            """
CREATE FUNCTION protect_issued_data() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Immutable record' USING ERRCODE='23514';
END $$;
CREATE TRIGGER document_locked BEFORE DELETE OR UPDATE ON billing_document
FOR EACH ROW WHEN (OLD.state='finalized') EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER snapshot_locked BEFORE DELETE OR UPDATE ON billing_snapshot
FOR EACH ROW EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER series_locked BEFORE DELETE ON business_numberseries
FOR EACH ROW EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER series_forward BEFORE UPDATE ON business_numberseries
FOR EACH ROW WHEN ((OLD.year_id,OLD.kind,OLD.registration_id,OLD.prefix)
IS DISTINCT FROM (NEW.year_id,NEW.kind,NEW.registration_id,NEW.prefix)
OR NEW.next_value<>OLD.next_value+1) EXECUTE FUNCTION protect_issued_data();

CREATE FUNCTION guard_document_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent uuid;
BEGIN
  IF TG_OP='UPDATE' AND OLD.document_id<>NEW.document_id THEN
    RAISE EXCEPTION 'Cannot move document lines' USING ERRCODE='23514';
  END IF;
  parent := CASE WHEN TG_OP='DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  IF NOT EXISTS (SELECT FROM billing_document WHERE id=parent AND state='draft' FOR UPDATE) THEN
    RAISE EXCEPTION 'Document lines are locked' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER document_item BEFORE INSERT OR UPDATE OR DELETE ON billing_documentline
FOR EACH ROW EXECUTE FUNCTION guard_document_line();

CREATE FUNCTION verify_document_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_TABLE_NAME='billing_snapshot') THEN
    IF NOT EXISTS (SELECT FROM billing_document WHERE id=NEW.document_id AND state='finalized') THEN
      RAISE EXCEPTION 'A draft cannot own an issue snapshot' USING ERRCODE='23514';
    END IF;
  ELSIF NEW.state='finalized' AND NOT EXISTS (
    SELECT FROM billing_snapshot WHERE document_id=NEW.id
  ) THEN
    RAISE EXCEPTION 'Missing immutable issue snapshot' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER snapshot_parent BEFORE INSERT ON billing_snapshot
FOR EACH ROW EXECUTE FUNCTION verify_document_snapshot();
CREATE CONSTRAINT TRIGGER require_snapshot AFTER INSERT OR UPDATE ON billing_document
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_document_snapshot();
""",
            """
DROP TRIGGER require_snapshot ON billing_document;
DROP TRIGGER snapshot_parent ON billing_snapshot;
DROP FUNCTION verify_document_snapshot();
DROP TRIGGER document_item ON billing_documentline;
DROP FUNCTION guard_document_line();
DROP TRIGGER series_forward ON business_numberseries;
DROP TRIGGER series_locked ON business_numberseries;
DROP TRIGGER document_locked ON billing_document;
DROP TRIGGER snapshot_locked ON billing_snapshot;
DROP FUNCTION protect_issued_data();
""",
        )
    ]

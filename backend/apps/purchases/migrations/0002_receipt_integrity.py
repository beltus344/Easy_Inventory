from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("inventory", "0002_ledger_integrity"), ("purchases", "0001_initial")]
    operations = [
        migrations.RunSQL(
            """
CREATE TRIGGER sealed_receipt BEFORE UPDATE OR DELETE ON purchases_receipt
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER sealed_delivery BEFORE UPDATE OR DELETE ON purchases_receiptline
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE FUNCTION verify_order_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' AND (
        (to_jsonb(NEW)-'received'-'updated_at') IS DISTINCT FROM
        (to_jsonb(OLD)-'received'-'updated_at') OR NEW.received<OLD.received
    ) THEN
        RAISE EXCEPTION 'Frozen purchase terms' USING ERRCODE='23514';
    END IF;
    IF NEW.received <> (
        SELECT COALESCE(sum(m.delta),0) FROM purchases_receiptline r
        JOIN inventory_movement m ON m.id=r.movement_id WHERE r.line_id=NEW.id
    ) THEN
        RAISE EXCEPTION 'Purchase receipt mismatch' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER order_line_totals BEFORE INSERT OR UPDATE ON purchases_orderline
FOR EACH ROW EXECUTE FUNCTION verify_order_line();
CREATE TRIGGER sealed_terms BEFORE DELETE ON purchases_orderline
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
""",
            """
DROP TRIGGER sealed_terms ON purchases_orderline;
DROP TRIGGER order_line_totals ON purchases_orderline;
DROP FUNCTION verify_order_line();
DROP TRIGGER sealed_delivery ON purchases_receiptline;
DROP TRIGGER sealed_receipt ON purchases_receipt;
""",
        )
    ]

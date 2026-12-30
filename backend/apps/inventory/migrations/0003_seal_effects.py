from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("commands", "0003_command_reason"),
        ("inventory", "0002_ledger_integrity"),
        ("purchases", "0002_receipt_integrity"),
        ("audit", "0002_auditevent_command"),
    ]
    operations = [
        migrations.RunSQL(
            """
-- Effects precede their command within the same transaction. Forbid adding later legs.
CREATE FUNCTION guard_open_command() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM commands_command WHERE id=NEW.command_id) THEN
        RAISE EXCEPTION 'Sealed command' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER movement_open_command BEFORE INSERT ON inventory_movement
FOR EACH ROW EXECUTE FUNCTION guard_open_command();

CREATE FUNCTION seal_stock_command() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    legs integer;
    net numeric;
    valid boolean;
BEGIN
    SELECT count(*), sum(m.delta), bool_and(
        (b.site_id=NEW.site_id OR (m.kind='transit_out' AND b.site_id=NEW.other_site_id))
        AND CASE NEW.operation
            WHEN 'stock.adjustment' THEN
                (m.kind IN ('opening','in') AND m.delta>0) OR
                (m.kind='out' AND m.delta<0) OR m.kind='set'
            WHEN 'stock.disposition' THEN
                (m.kind='disposition_out' AND m.delta<0) OR (m.kind='disposition_in' AND m.delta>0)
            WHEN 'stock.transfer.dispatch' THEN m.transfer_id IS NOT NULL AND
                ((m.kind='dispatch' AND m.delta<0) OR (m.kind='transit_in' AND m.delta>0))
            WHEN 'stock.transfer.receive' THEN m.transfer_id IS NOT NULL AND
                ((m.kind='transit_out' AND m.delta<0) OR (m.kind='transfer_in' AND m.delta>0))
            WHEN 'stock.count.reconcile' THEN m.kind='reconciliation' AND m.count_id IS NOT NULL
            WHEN 'purchase.receive' THEN m.kind='purchase' AND m.delta>0 AND EXISTS (
                SELECT FROM purchases_receiptline l JOIN purchases_receipt r ON l.receipt_id=r.id
                JOIN purchases_orderline o ON l.line_id=o.id
                WHERE l.movement_id=m.id AND r.command_id=NEW.id AND o.sku_id=b.sku_id AND o.order_id=r.order_id
            )
            ELSE false
        END
    ) INTO legs,net,valid FROM inventory_movement m JOIN inventory_balance b ON b.id=m.balance_id
      WHERE m.command_id=NEW.id;
    IF (legs>0 AND (valid IS NOT TRUE OR NEW.state<>'saved')) OR
        (NEW.state='saved' AND CASE
          WHEN NEW.operation='stock.adjustment' THEN legs<>1
          WHEN NEW.operation='stock.count.reconcile' THEN legs>1
          WHEN NEW.operation IN ('stock.disposition','stock.transfer.dispatch','stock.transfer.receive')
              THEN legs<>2 OR net<>0
          WHEN NEW.operation='purchase.receive' THEN legs<1
          ELSE legs<>0 END)
    THEN
        RAISE EXCEPTION 'Inconsistent stock command' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER seal_stock_effects AFTER INSERT ON commands_command
FOR EACH ROW EXECUTE FUNCTION seal_stock_command();
CREATE TRIGGER preserve_stock_command BEFORE UPDATE OR DELETE ON commands_command
FOR EACH ROW WHEN (OLD.operation LIKE 'stock.%' OR OLD.operation LIKE 'purchase.%')
EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER preserve_stock_audit BEFORE UPDATE OR DELETE ON audit_auditevent
FOR EACH ROW WHEN (OLD.action LIKE 'stock.%' OR OLD.action LIKE 'purchase.%')
EXECUTE FUNCTION reject_stock_edit();
""",
            """
DROP TRIGGER preserve_stock_audit ON audit_auditevent;
DROP TRIGGER preserve_stock_command ON commands_command;
DROP TRIGGER seal_stock_effects ON commands_command;
DROP FUNCTION seal_stock_command();
DROP TRIGGER movement_open_command ON inventory_movement;
DROP FUNCTION guard_open_command();
""",
        )
    ]

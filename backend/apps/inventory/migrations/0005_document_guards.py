from django.db import migrations

MULTI = "('stock.transfer.dispatch','stock.transfer.receive','stock.count.reconcile','purchase.return.approve')"


class Migration(migrations.Migration):
    dependencies = [
        ("inventory","0004_transferdiscrepancy_and_more"),
        ("purchases","0003_purchasereturn_returnline_invoicematch_and_more"),
    ]
    operations = [migrations.RunSQL(f"""
DROP TRIGGER seal_stock_effects ON commands_command;
CREATE TRIGGER seal_stock_effects AFTER INSERT ON commands_command
FOR EACH ROW WHEN (NEW.operation NOT IN {MULTI}) EXECUTE FUNCTION seal_stock_command();

CREATE FUNCTION seal_inventory_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    legs integer;
    valid boolean;
BEGIN
    SELECT count(*), bool_and(CASE NEW.operation
        WHEN 'stock.count.reconcile' THEN b.site_id=NEW.site_id AND EXISTS (
            SELECT FROM inventory_stockcount c WHERE c.id=m.count_id AND c.balance_id=b.id
            AND c.decided_id=NEW.id AND c.observed-c.expected=m.delta AND c.observed=m.after)
        WHEN 'purchase.return.approve' THEN b.site_id=NEW.site_id AND m.kind='purchase_return'
            AND EXISTS (SELECT FROM purchases_returnline l
                JOIN purchases_purchasereturn r ON l.request_id=r.id
                JOIN purchases_receiptline o ON l.original_id=o.id
                WHERE r.decided_id=NEW.id AND r.receipt_id=o.receipt_id AND l.source_id=b.id
                AND l.movement_id=m.id AND l.quantity=-m.delta)
        ELSE EXISTS (SELECT FROM inventory_transfer t JOIN inventory_balance s ON t.source_id=s.id
            WHERE t.id=m.transfer_id AND (s.sku_id,s.lot_id,s.serial_id)
              IS NOT DISTINCT FROM (b.sku_id,b.lot_id,b.serial_id)
            AND CASE NEW.operation
            WHEN 'stock.transfer.dispatch' THEN s.site_id=NEW.site_id AND t.destination_id=NEW.other_site_id
                AND abs(m.delta)=coalesce(t.approved,t.requested) AND (
                    (m.kind='dispatch' AND m.delta<0 AND b.id=t.source_id) OR
                    (m.kind='transit_in' AND m.delta>0 AND b.site_id=s.site_id AND b.condition='transit'))
            ELSE s.site_id=NEW.other_site_id AND t.destination_id=NEW.site_id AND (
                (m.kind='transit_out' AND m.delta<0 AND b.site_id=s.site_id AND b.condition='transit') OR
                (m.kind='transfer_in' AND m.delta>0 AND b.site_id=t.destination_id
                    AND b.condition IN ('sellable','quarantined')))
            END)
        END)
    INTO legs,valid FROM inventory_movement m JOIN inventory_balance b ON b.id=m.balance_id
    WHERE m.command_id=NEW.id;
    IF (legs>0 AND (NEW.state<>'saved' OR valid IS NOT TRUE)) OR
       (NEW.state='saved' AND CASE NEW.operation
         WHEN 'purchase.return.approve' THEN legs=0 OR legs<>(
            SELECT count(*) FROM purchases_returnline l JOIN purchases_purchasereturn r
            ON r.id=l.request_id WHERE r.decided_id=NEW.id)
         WHEN 'stock.count.reconcile' THEN legs<>(
            SELECT count(*) FROM inventory_stockcount WHERE decided_id=NEW.id AND observed<>expected)
         ELSE legs=0 OR EXISTS (SELECT FROM inventory_movement WHERE command_id=NEW.id
           GROUP BY transfer_id HAVING count(*)<>2 OR sum(delta)<>0)
       END)
    THEN RAISE EXCEPTION 'Incomplete inventory document' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER seal_inventory_document AFTER INSERT ON commands_command
FOR EACH ROW WHEN (NEW.operation IN {MULTI}) EXECUTE FUNCTION seal_inventory_document();
CREATE TRIGGER sealed_match BEFORE UPDATE OR DELETE ON purchases_invoicematch
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER sealed_discrepancy BEFORE UPDATE OR DELETE ON inventory_transferdiscrepancy
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER sealed_return_line BEFORE UPDATE OR DELETE ON purchases_returnline
FOR EACH ROW WHEN (OLD.movement_id IS NOT NULL) EXECUTE FUNCTION reject_stock_edit();
""","""
DROP TRIGGER sealed_return_line ON purchases_returnline;
DROP TRIGGER sealed_discrepancy ON inventory_transferdiscrepancy;
DROP TRIGGER sealed_match ON purchases_invoicematch;
DROP TRIGGER seal_inventory_document ON commands_command;
DROP FUNCTION seal_inventory_document();
DROP TRIGGER seal_stock_effects ON commands_command;
CREATE TRIGGER seal_stock_effects AFTER INSERT ON commands_command
FOR EACH ROW EXECUTE FUNCTION seal_stock_command();
""")]

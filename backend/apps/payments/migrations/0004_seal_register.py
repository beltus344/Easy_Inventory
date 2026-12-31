from django.db import migrations

MULTI="'stock.transfer.dispatch','stock.transfer.receive','stock.count.reconcile','purchase.return.approve'"
IMMUTABLE=("sales_sale","sales_allocation","sales_returnitem","payments_payment","payments_allocation","payments_refund","payments_cashmovement")


def snapshot_guard(predicate):
    return f"""
DROP TRIGGER document_locked ON billing_document;
CREATE TRIGGER document_locked BEFORE DELETE OR UPDATE ON billing_document
FOR EACH ROW WHEN (OLD.state {predicate}) EXECUTE FUNCTION protect_issued_data();
CREATE OR REPLACE FUNCTION verify_document_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='billing_snapshot' THEN
        IF NOT EXISTS (SELECT FROM billing_document WHERE id=NEW.document_id AND state {predicate}) THEN
            RAISE EXCEPTION 'Draft snapshot' USING ERRCODE='23514';
        END IF;
    ELSIF NEW.state {predicate} AND NOT EXISTS (SELECT FROM billing_snapshot WHERE document_id=NEW.id) THEN
        RAISE EXCEPTION 'Missing snapshot' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
"""


def stock_guard(exceptions):
    return f"""
DROP TRIGGER seal_stock_effects ON commands_command;
CREATE TRIGGER seal_stock_effects AFTER INSERT ON commands_command
FOR EACH ROW WHEN (NEW.operation NOT IN ({exceptions})) EXECUTE FUNCTION seal_stock_command();
"""


FORWARD="""
ALTER TABLE pos_shift ADD CONSTRAINT shift_location FOREIGN KEY(site_id,branch_id)
 REFERENCES business_site(id,branch_id), ADD CONSTRAINT shift_terminal FOREIGN KEY(terminal_id,site_id)
 REFERENCES business_terminalsite(terminal_id,site_id);
CREATE TRIGGER sealed_pos_command BEFORE DELETE OR UPDATE ON commands_command
 FOR EACH ROW WHEN (OLD.operation LIKE 'pos.%') EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER sealed_pos_audit BEFORE DELETE OR UPDATE ON audit_auditevent
 FOR EACH ROW WHEN (OLD.action LIKE 'pos.%') EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER register_sale_insert BEFORE INSERT ON sales_sale FOR EACH ROW EXECUTE FUNCTION guard_open_command();
CREATE TRIGGER register_cash_insert BEFORE INSERT ON payments_cashmovement FOR EACH ROW EXECUTE FUNCTION guard_open_command();
CREATE TRIGGER sealed_return BEFORE UPDATE OR DELETE ON sales_salereturn
 FOR EACH ROW WHEN (OLD.state<>'pending') EXECUTE FUNCTION protect_issued_data();
CREATE TRIGGER sealed_adjustment BEFORE UPDATE OR DELETE ON pos_adjustment
 FOR EACH ROW WHEN (OLD.state<>'pending') EXECUTE FUNCTION protect_issued_data();
CREATE FUNCTION guard_shift() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='DELETE' OR OLD.state='closed' OR
        (NEW.operator_id,NEW.terminal_id,NEW.site_id,NEW.branch_id,NEW.opened_id,NEW.opening,NEW.created_at)
        IS DISTINCT FROM
        (OLD.operator_id,OLD.terminal_id,OLD.site_id,OLD.branch_id,OLD.opened_id,OLD.opening,OLD.created_at)
        OR (OLD.state='pending' AND (NEW.state<>'closed' OR
            (NEW.closing_id,NEW.counted,NEW.notes) IS DISTINCT FROM (OLD.closing_id,OLD.counted,OLD.notes)))
        OR (NEW.state<>'open' AND NEW.expected IS DISTINCT FROM
            (SELECT sum(delta) FROM payments_cashmovement WHERE shift_id=OLD.id))
    THEN RAISE EXCEPTION 'Invalid drawer transition' USING ERRCODE='23514'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER shift_guard BEFORE DELETE OR UPDATE ON pos_shift FOR EACH ROW EXECUTE FUNCTION guard_shift();

CREATE FUNCTION guard_register_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cmd uuid;
BEGIN
    CASE TG_TABLE_NAME
    WHEN 'payments_payment' THEN
        SELECT command_id INTO cmd FROM sales_sale WHERE id=NEW.sale_id;
    WHEN 'payments_allocation' THEN
        SELECT s.command_id INTO cmd FROM payments_payment p JOIN sales_sale s ON s.id=p.sale_id
        WHERE p.id=NEW.payment_id AND p.amount=NEW.amount AND NEW.document_id=s.document_id;
    WHEN 'payments_refund' THEN
        SELECT r.decision_id INTO cmd FROM sales_salereturn r JOIN payments_payment p ON p.sale_id=r.sale_id
        JOIN sales_sale s ON s.id=p.sale_id WHERE r.id=NEW.request_id AND p.id=NEW.original_id
        AND p.method='Cash' AND p.amount=NEW.amount AND s.status='paid';
    WHEN 'sales_returnitem' THEN
        SELECT r.submitted_id INTO cmd FROM sales_salereturn r JOIN sales_sale s ON r.sale_id=s.id
        JOIN billing_documentline l ON l.document_id=s.document_id WHERE r.id=NEW.request_id AND l.id=NEW.original_id;
    WHEN 'sales_allocation' THEN
        SELECT command_id INTO cmd FROM inventory_movement WHERE id=NEW.movement_id AND kind IN ('sale','sale_return');
    END CASE;
    IF cmd IS NULL OR EXISTS(SELECT FROM commands_command WHERE id=cmd) THEN
        RAISE EXCEPTION 'Unmatched or late register detail' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;

CREATE FUNCTION seal_register() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sale sales_sale; receipt billing_document; drawer pos_shift; ret sales_salereturn;
BEGIN
    IF NEW.state<>'saved' THEN
        IF EXISTS (SELECT FROM inventory_movement WHERE command_id=NEW.id)
        OR EXISTS (SELECT FROM payments_cashmovement WHERE command_id=NEW.id)
        OR EXISTS (SELECT FROM sales_sale WHERE command_id=NEW.id)
        THEN RAISE EXCEPTION 'Conflict with effects' USING ERRCODE='23514'; END IF;
        RETURN NEW;
    END IF;
    SELECT * INTO drawer FROM pos_shift WHERE terminal_id=NEW.terminal_id AND site_id=NEW.site_id
        AND branch_id=NEW.branch_id AND (closed_at IS NULL OR closing_id=NEW.id OR reviewed_id=NEW.id);
    IF NOT FOUND OR (drawer.operator_id=NEW.actor_id)=(NEW.operation IN
        ('pos.approve','pos.adjustment.approve','pos.adjustment.decline','pos.return.approve','pos.return.decline'))
        OR (drawer.state<>'open' AND NEW.operation NOT IN ('pos.close','pos.approve'))
        OR EXISTS (SELECT FROM payments_cashmovement m WHERE m.command_id=NEW.id AND
            (m.shift_id<>drawer.id OR CASE m.kind
            WHEN 'opening' THEN drawer.opened_id<>NEW.id OR m.delta<>drawer.opening
            WHEN 'sale' THEN NEW.operation<>'pos.checkout'
            WHEN 'refund' THEN NEW.operation<>'pos.return.approve'
            WHEN 'adjustment' THEN NOT EXISTS (SELECT FROM pos_adjustment a WHERE a.decision_id=NEW.id
                AND a.state='approved' AND a.delta=m.delta AND a.shift_id=drawer.id)
            ELSE NEW.operation<>'pos.movement' OR m.kind NOT IN ('deposit','withdrawal') END))
    THEN RAISE EXCEPTION 'Invalid register scope' USING ERRCODE='23514'; END IF;
    IF NEW.operation='pos.checkout' THEN
        SELECT * INTO sale FROM sales_sale WHERE command_id=NEW.id AND shift_id=drawer.id;
        SELECT * INTO receipt FROM billing_document WHERE id=sale.document_id AND state='internal'
            AND actor_id=drawer.operator_id AND branch_id=drawer.branch_id AND installation_id=NEW.installation_id;
        IF NOT FOUND OR receipt.total<=0 OR receipt.total IS DISTINCT FROM
            (SELECT sum(gross) FROM billing_documentline WHERE document_id=receipt.id)
            OR receipt.total IS DISTINCT FROM (SELECT sum(amount) FROM payments_payment WHERE sale_id=sale.id)
            OR (sale.status='paid')<> (NOT EXISTS (SELECT FROM payments_payment WHERE sale_id=sale.id AND method<>'Cash'))
            OR EXISTS (SELECT FROM payments_payment p WHERE p.sale_id=sale.id AND
                (NOT EXISTS (SELECT FROM payments_allocation WHERE payment_id=p.id)
                OR (p.method='Cash' AND NOT EXISTS (SELECT FROM payments_cashmovement
                    WHERE command_id=NEW.id AND payment_id=p.id AND delta=p.amount))))
            OR EXISTS (SELECT FROM billing_documentline l WHERE l.document_id=receipt.id AND
                (l.discount<>0 OR l.tax IS DISTINCT FROM 0 OR l.quantity IS DISTINCT FROM
                (SELECT -sum(m.delta) FROM sales_allocation a JOIN inventory_movement m ON m.id=a.movement_id
                 WHERE a.line_id=l.id AND m.command_id=NEW.id)))
            OR EXISTS (SELECT FROM inventory_movement m JOIN inventory_balance b ON b.id=m.balance_id
                WHERE m.command_id=NEW.id AND (m.delta>=0 OR m.kind<>'sale' OR b.site_id<>NEW.site_id
                OR b.condition<>'sellable' OR NOT EXISTS (SELECT FROM sales_allocation a
                    JOIN billing_documentline l ON l.id=a.line_id WHERE l.document_id=receipt.id
                    AND a.movement_id=m.id AND a.original_id IS NULL AND l.sku_id=b.sku_id)))
        THEN RAISE EXCEPTION 'Incomplete register sale' USING ERRCODE='23514'; END IF;
    ELSIF NEW.operation='pos.return.approve' THEN
        SELECT * INTO ret FROM sales_salereturn WHERE decision_id=NEW.id AND shift_id=drawer.id;
        SELECT * INTO sale FROM sales_sale WHERE id=ret.sale_id;
        IF NOT FOUND OR (sale.status='paid')<>(ret.state='refunded')
            OR (ret.state='refunded')<>EXISTS (SELECT FROM payments_refund f JOIN payments_cashmovement m
                 ON m.refund_id=f.id WHERE f.request_id=ret.id AND m.delta=-f.amount AND m.command_id=NEW.id)
            OR (SELECT count(*) FROM inventory_movement WHERE command_id=NEW.id)<>
               (SELECT count(*) FROM inventory_movement WHERE command_id=sale.command_id)
            OR EXISTS (SELECT FROM inventory_movement m JOIN inventory_balance b ON b.id=m.balance_id
                WHERE m.command_id=NEW.id AND NOT EXISTS (
                 SELECT FROM sales_allocation a JOIN sales_allocation o ON a.original_id=o.id
                 JOIN inventory_movement orig ON orig.id=o.movement_id JOIN inventory_balance ob ON ob.id=orig.balance_id
                 JOIN sales_returnitem i ON a.returned_id=i.id WHERE a.movement_id=m.id AND i.request_id=ret.id
                 AND i.original_id=o.line_id AND a.line_id=o.line_id AND orig.command_id=sale.command_id
                 AND b.site_id=NEW.site_id AND m.delta=-orig.delta AND b.condition=i.condition
                 AND (b.sku_id,b.site_id,b.lot_id,b.serial_id) IS NOT DISTINCT FROM (ob.sku_id,ob.site_id,ob.lot_id,ob.serial_id)))
        THEN RAISE EXCEPTION 'Incomplete register return' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER seal_register AFTER INSERT ON commands_command
FOR EACH ROW WHEN (NEW.operation LIKE 'pos.%') EXECUTE FUNCTION seal_register();
"""

REVERSE="""
DROP TRIGGER seal_register ON commands_command;
DROP FUNCTION seal_register();
DROP FUNCTION guard_register_insert();
DROP TRIGGER shift_guard ON pos_shift;
DROP FUNCTION guard_shift();
DROP TRIGGER sealed_adjustment ON pos_adjustment;
DROP TRIGGER sealed_return ON sales_salereturn;
DROP TRIGGER register_cash_insert ON payments_cashmovement;
DROP TRIGGER register_sale_insert ON sales_sale;
DROP TRIGGER sealed_pos_audit ON audit_auditevent;
DROP TRIGGER sealed_pos_command ON commands_command;
ALTER TABLE pos_shift DROP CONSTRAINT shift_location, DROP CONSTRAINT shift_terminal;
"""

class Migration(migrations.Migration):
    dependencies=[("payments","0003_initial"),("billing","0003_remove_document_document_number_state_and_more"),
        ("inventory","0005_document_guards"),("access","0004_terminalaccess"),("accounts","0010_pos_grants"),("products","0003_sku_non_taxable")]
    operations=[
        migrations.RunSQL(
            snapshot_guard("IN ('finalized','internal')")+stock_guard(MULTI+",'pos.checkout','pos.return.approve'")+FORWARD,
            REVERSE+stock_guard(MULTI)+snapshot_guard("='finalized'")),
        *[migrations.RunSQL(f"CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON {table} FOR EACH ROW EXECUTE FUNCTION protect_issued_data();",
                           f"DROP TRIGGER immutable ON {table};") for table in IMMUTABLE],
        *[migrations.RunSQL(f"CREATE TRIGGER valid_parent BEFORE INSERT ON {table} FOR EACH ROW EXECUTE FUNCTION guard_register_insert();",
                           f"DROP TRIGGER valid_parent ON {table};") for table in IMMUTABLE if table not in ("sales_sale","payments_cashmovement")]
    ]

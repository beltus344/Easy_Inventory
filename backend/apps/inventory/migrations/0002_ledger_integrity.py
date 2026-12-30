from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("inventory", "0001_initial")]
    operations = [
        migrations.RunSQL(
            """
CREATE FUNCTION reject_stock_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Immutable stock evidence' USING ERRCODE='23514';
END $$;
CREATE TRIGGER sealed_move BEFORE UPDATE OR DELETE ON inventory_movement
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER sealed_lot BEFORE UPDATE OR DELETE ON inventory_lot
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();
CREATE TRIGGER sealed_serial BEFORE UPDATE OR DELETE ON inventory_serial
FOR EACH ROW EXECUTE FUNCTION reject_stock_edit();

CREATE FUNCTION guard_stock_bucket() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        IF NEW.quantity<>0 OR NEW.version<>1 OR NOT EXISTS (
            SELECT FROM products_sku s WHERE s.id=NEW.sku_id
            AND (s.tracking IN ('batch','both'))=(NEW.lot_id IS NOT NULL)
            AND (s.tracking IN ('serial','both'))=(NEW.serial_id IS NOT NULL)
            AND (NEW.lot_id IS NULL OR EXISTS (
                SELECT FROM inventory_lot l WHERE l.id=NEW.lot_id AND l.sku_id=s.id
                AND (l.expiry IS NOT NULL)=s.expiry_tracking))
            AND (NEW.serial_id IS NULL OR EXISTS (
                SELECT FROM inventory_serial n WHERE n.id=NEW.serial_id AND n.sku_id=s.id
                AND n.lot_id IS NOT DISTINCT FROM NEW.lot_id))
        ) THEN
            RAISE EXCEPTION 'Invalid stock identity or starting balance' USING ERRCODE='23514';
        END IF;
    ELSIF TG_OP='DELETE' OR pg_trigger_depth()=1 THEN
        RAISE EXCEPTION 'Only movements can change balances' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER stock_bucket_guard BEFORE INSERT OR UPDATE OR DELETE ON inventory_balance
FOR EACH ROW EXECUTE FUNCTION guard_stock_bucket();

CREATE FUNCTION apply_stock_move() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE inventory_balance SET quantity=NEW.after, version=NEW.version, updated_at=NEW.created_at
    WHERE id=NEW.balance_id AND version+1=NEW.version AND quantity+NEW.delta=NEW.after
    AND (NEW.kind<>'opening' OR version=1);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Movement does not continue balance' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER project_move AFTER INSERT ON inventory_movement
FOR EACH ROW EXECUTE FUNCTION apply_stock_move();
""",
            """
DROP TRIGGER project_move ON inventory_movement;
DROP FUNCTION apply_stock_move();
DROP TRIGGER stock_bucket_guard ON inventory_balance;
DROP FUNCTION guard_stock_bucket();
DROP TRIGGER sealed_move ON inventory_movement;
DROP TRIGGER sealed_lot ON inventory_lot;
DROP TRIGGER sealed_serial ON inventory_serial;
DROP FUNCTION reject_stock_edit();
""",
        )
    ]

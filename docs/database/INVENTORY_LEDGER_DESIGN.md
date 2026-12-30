# Physical inventory ledger

Today [stock.ts](../../frontend/src/features/inventory/stock.ts) addresses product and location. The browser [valuation](../../frontend/docs/INVENTORY_VALUATION.md) uses a reference cost. The design keeps the shop and every warehouse distinct, including locations with no stock row. Product pickers return authorized active locations with explicit zero for missing buckets. Never silently substitute the first location.

## Posting rule

A stock balance is the synchronous projection of all signed `stock_move.delta` for (site, SKU, lot or null, serial or null, condition). New buckets start at quantity zero and version one. A nonzero effect increments version once, appends the effect, resulting quantity and version and updates the projection atomically. Preserve zero buckets and distinguish a missing version from stale version one. Require positive base quantities before direction is applied. For multiple lines on a bucket validate the aggregate, then assign deterministic per-leg ordinals. Reversals link to the original and use its units. For serial moves debit before credit within the transaction.

One kg sold as 250 g uses exactly 250 base grams with a 1,000 to 1 conversion. Reject incompatible units, excess scale and a fractional serial. Record unit, conversion version and original quantity in frozen facts. Validate SKU tracking flags, lot ownership, expiry, condition and serial custody. Require an explicit lot/serial when needed. Never pick a lot by an implicit FIFO, expiry or cost rule. Saleable excludes damaged and quarantine. Browser reservations reduce the local available display only. A held cart is no server reservation.

|Operation|Locked evidence, state and movement|
|---|---|
|Opening and manual changes|Require site, authority, reason, expected version and count evidence. Opening is allowed once before movement history. Absolute edit posts final minus locked value. Reject unchanged adjustments. Distinguish in, out, correction, waste and authorized reversal. No negative quantity.|
|Damage, release and waste|Reclassify by two equal opposite effects for the same identity and site. Require approval for release. Waste consumes from the evidenced bucket with disposition and approved write-off. Never both reclassify and deduct the same units as waste.|
|Physical count|Open a scoped count with stable membership and expected versions. Include missing buckets as zero where authorized. Capture observed value, observer and time. Detect new buckets in scope and changed versions at close. Require recount on any drift. Approve variance and post only nonzero differences once, then seal reconciled. A cancelled count has no effect.|
|Transfer|Request records source and target, quantities and source versions. No stock move on request, rejection or cancellation. Approver verifies both sites and distinct source/target, identity and condition. Decision transitions requested → posted with paired legs, or rejected. No second approval. Physical transit, partial dispatch and cross-registration documents require a separate approved flow.|
|Purchase|Approved PO reserves no units. Receipt validates supplier, approved line and remaining quantity. Split by lot/serial. Create receipt and positive moves once. Invoice matching and supplier settlement never add stock again.|
|Sale and credit|Deduct once on posted sale or qualifying issue. Estimate, reprint, hold, collection, payment verification and refund alone have no stock effect.|
|Returns|Restore the original physical units to saleable, quarantine or damaged according to inspection. A supplier return reduces evidenced eligible stock. Use original line links and original movement splits, verify cumulative quantities. A financial-only correction requires explicit policy.|
|Archive|Lock SKU against **all** new moves, check all sites and conditions, pending transfers, orders, counts, reservations and outstanding terminal dependencies. Reject with scoped explanation on any exposure. Retain barcodes, history and FK links. Reactivate only by a new authorized decision.|

A complete issue derives the updated saleable view from that commit. Emit scoped change records for balances, prices, category names and status. Invalidate affected POS queries after success. On refresh subtract only local reservations absent from the server snapshot. [Offline design](../architecture/OFFLINE_SYNC_DESIGN.md) specifies the acknowledgment boundary.

## Value is a separate decision

|Method under consideration|Required evidence and consequences|
|---|---|
|FIFO|Open receipt layers and consumption links per site, residual quantity locks, deterministic transfer and return layer restoration. New schema review required before selection.|
|Moving weighted average|Serialized quantity/value pool, rounding remainder and zero-stock reset decisions. Backdated receipt costs can require revaluation.|
|Specific identification|Exact acquisition and return links for each tracked unit. Reject sales without provenance.|
|Standard cost|Approved dated standards and explicit purchase/cost variance reporting.|

No method is selected. Record signed `valuation` effects with method version, unit basis, source and any correction. Match quantity effects by move and reconcile summed value against inventory control per period. Transfer carrying value must conserve across sites unless an approved variance is posted. Missing approved costs block dependent financial postings and profit/valuation claims. A changed catalog cost never reprices historical issues.

Rebuild balances from ordered effects in a consistent read. Compare version continuity, signed sum, after-quantity, serial uniqueness, stock-to-source totals, transfer pairs and valuation control. Quarantine a discrepancy, preserve evidence, investigate and use an approved compensating command. Never patch a ledger to agree with a screen.

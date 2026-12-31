# Posting rules and decisions

These are observed frontend conventions and proposed service boundaries. Values are mock INR. No provider, statutory or accounting assurance follows from a passing test.

## Connected register

Phase 14.5B uses the [local connected register](../../backend/README.md#local-connected-register). These rules apply independently of the demo conventions below.

- Every command rechecks its owner, grants and branch/site/terminal mapping. Use matching UUIDs for `commandId` and `Idempotency-Key`. Preserve sale/cart and tender UUIDs on retry. Check `commands/{id}/` after an uncertain response. A different payload conflicts. Review and close actions require the resource version in `If-Match`.
- Quotes are read-only and reserve nothing. Checkout locks and recomputes all line quantities, prices, stock splits and payments. Whole paise only. Missing MRP is allowed. A price above MRP, nonzero GST, missing explicit non-taxable flag, discounts, overrides, credit and unsupported tender methods are rejected. See [worked examples](../database/FINANCIAL_TRANSACTION_DESIGN.md#phase-145-local-receipt-boundary).
- The database transaction contains the internal receipt, snapshot, stock ledger and balances, tender allocations, cash effects, command result and audit. A failure rolls back the effects. Conflicts can retain an unsuccessful command. External verification is never inferred from a reference.
- A full original-site return requires independent approval. Cash-only sales refund the original retained amount from the requesting operator’s open drawer. Other sales allow physical return only and remain unsettled. Returns never rewrite a receipt.
- Read `returnLimits` on the sale alongside the unchanged receipt snapshot. Each line has an original UUID, SKU, sold and remaining base quantity. Pending and approved returns consume capacity. Decline releases it. Optional `items` on a return must cover every original line once in full. Requests lock the original sale and reserve one obligation for each allocated tender. Quantities retain six decimal places. Unique constraints and original movement links prevent duplicate full reversals. Partial quantities remain blocked pending lot, serial, refund allocation and rounding decisions.
- Under the shift lock, a different authorized user approves or declines the goods. A decline cancels obligations. Approval records stock and approves obligations. A single cash refund also settles atomically against the original retained payment with one drawer movement. Insufficient cash rolls back approval. For manual UPI or card the obligation stays approved and unpaid. No external verification or financial posting occurs.
- A separate `POST /api/v2/returns/{id}/handover/` requires the return version, a reason, the open return shift and its location context. A Manager or higher with review access other than the requesting operator can explicitly accept responsibility, including the original reviewer. Only a single original UPI or card allocation covering the full receipt qualifies. The command records the responsible user, time and reason. Any split, cash exposure, missing evidence or incomplete approval blocks handover. An accepted obligation remains visible after closure under `returns/?state=unsettled`. Future settlement must append its own evidence without changing the drawer.
- Payment history separates reserved, refunded and remaining paise. Return details distinguish the original payment status from refund settlement and expose independent review and handover evidence. See the [financial decision options](../database/FINANCIAL_TRANSACTION_DESIGN.md#partial-allocation-options-for-approval) before enabling any new allocation rule.
- Expected cash equals opening plus retained cash, deposits and signed approved adjustments less withdrawals and cash refunds. No outstanding collection source is eligible. Do not count card, UPI, tendered change or any other drawer. A pending variance freezes the register until reviewed.

## Offline posting

The [cash pilot](../../backend/README.md#offline-cash-pilot) inherits connected price, registration, eligibility and whole-paise rules. Only base quantities from the named allocation, lot and serial can post. Cash retained equals tender less change. Include accepted sales when checking the cumulative ceiling. Keep uncertain cash visible separately because the server may already have posted it.

Issuance locks the reviewer command, drawer, articles and balances. Free stock equals sellable unexpired quantity less unconsumed allocations on every unreleased grant. Restrict online sales, negative movements and transfers to this free quantity. Defer overlapping counts, resets and archival. Reserving stock does not change physical quantity, value or accounting.

Submission locks the actor, command UUID, drawer, grant and affected stock. Recheck current access, identity, chronology, sequence, caps, stock and immutable catalog facts. Consume allowances and invoke the existing checkout in the same PostgreSQL transaction as submission, outcome and audit. Roll back business effects on conflict and preserve the command and original evidence. Invalid input or denied access can fail before command creation. The browser must retain its evidence either way.

A physical exchange may already have occurred even when posting fails. Block the drawer until the operator seals the entire journal and an independent supervisor releases it. Reconciliation records evidence only. No automatic repricing, replacement transaction, refund, write-off or ledger correction is approved.

## Money and inventory

- Transport integer paise as decimal strings in workspace rows. Serialized line amounts are safe integers. Parse user input with at most two rupee decimals. Do all intermediate percentage arithmetic in integers and reject unsafe totals. [Precision helpers](../../frontend/src/features/taxation/precision.ts) convert rates into hundredths of a percent. The regression case ₹50 × 0.57% now rounds to ₹0.29.
- In the demo add line, manual invoice, customer and valid coupon percentages. Reject negative rates, more than two decimals and totals above 100%. Apply once to each line gross and round half up to paise. At the existing rates, inclusive tax is rounded net × rate / (100 + rate). Exclusive tax is rounded net × rate / 100 and added. A normal invoice uses zero GST. A local split truncates half towards zero for CGST and leaves the remainder to SGST. Interstate uses IGST. Refunds reverse the original signed amounts. See [finance examples](../../frontend/tests/retail.test.ts).
- Base stock is a whole count. Packs add the specified number of units. A SKU priced and stocked per gram accepts kilograms to three decimals. No automatic scale capture, fractional paise, inferred conversions or lot selection. Valuation remains the [current cost projection](../../frontend/docs/INVENTORY_VALUATION.md). Current catalog changes cannot reprice issued sales. No FIFO, weighted-average cost or automatic purchase cost change has been introduced.
- Record local calendar dates in Asia/Kolkata. Exchange new instants in UTC with a timezone designator. Service time determines posting periods. Preserve original device time as audit metadata. Legacy shift times may be local clock strings only.

## Proposed atomic commands

Each row below is one durable operation. Resolve identity, authorize scope and idempotency, lock affected state in consistent order, compare versions, recompute, validate, post all effects and save outcome and audit before acknowledgment. Abort the entire write on failure. Trigger downstream jobs only after commit.

|Operation|Inputs and state transition|Effects and safeguards|
|---|---|---|
|Installation|Private installation authority, incomplete state, validated business and owner|Complete once with initial sites, terminal and owner invitation. No public signup. Never accept a client flag as setup authority.|
|Shift|Open with cash, add reasoned events, count and close|Require matching operator, terminal, currency and site. Resolve outstanding offline sales before closing. Persist variance, prevent late events and duplicate open drawers.|
|Checkout or invoice issue|Draft or held cart → priced document → issued or rejected|Recheck SKU, variant, quantity, price version, tax jurisdiction, discounts, grant, drawer and available stock. Reserve number once at commit. Save frozen lines, identity and issue tenders. Commit stock, receivable, payments, balanced journal and audit together.|
|Estimate or note|Quotation or proforma → stored draft. Credit or debit note → customer adjustment|Estimates post no stock, cash or revenue. Demo notes require a customer and affect signed balances without stock. Approve reference and conversion policy before real posting. A draft delivery challan preview has no posting effect.|
|Collection or disbursement|Open balance → part payment → settled|Lock invoice and validate remaining amount. Append independent tender and drawer effects. Cash, UPI and card are simulated. Cash plus card or UPI must sum exactly and both parts must be positive. On-account requires a customer. External verification and retry state need a provider-specific design.|
|Sale return|Eligible original → linked full reversal|Require reason and original quantities. Prevent second return and collection on reversed documents. Restore stock, reverse tax, cost and actual payments once. Remaining unpaid credit is offset. Keep original and its initial balance immutable. No partial refund allocation.|
|Purchase order|Create → approve → receive part or all|No stock at order creation. For each delivery, lock order lines, prevent duplicate reference, check remaining quantities, post movements, purchase invoice, supplier payable and audit together. Current partial deliveries post separately and the order tracks cumulative receipts. The one-shot demo path converts its order into an invoice. Preserve both identities on the server.|
|Purchase return|Eligible invoice → linked full credit → settle supplier refund|Check goods available. Reduce quantities once. Cancel unpaid balance and expose only paid amount as supplier credit. Record actual refund separately. A purchase discount reduces the taxable line before exclusive tax. Delivery-level rounding may differ from aggregate rounding.|
|Count, damage or transfer|Authorized observed quantity or reasoned delta, transfer request → approved|Validate versions and reservations. Preserve signed delta, resulting balance and reason. Transfer both legs or neither. Prevent negative availability and archiving stocked products.|
|Recovery and sync|Verified original envelope → one command outcome|Run the same domain validations as online posting. Return the frozen submission echo and canonical references separately. Follow [sync protocol](OFFLINE_SYNC_PROTOCOL.md).|

## Approval register

|Owner|Decision required before production|
|---|---|
|Accountant and tax adviser|Applicable rates, place of supply, registration and HSN eligibility, normal invoice conditions, tax point, inclusive/exclusive conversion, discount stacking and order, delivery vs document rounding, half-paise and odd GST allocation, charge or credit notes, invoice series, cancellation and retention. No statutory filing claim.|
|Finance and payments|Tender allocation, provider settlement and reversals, rounding/overpayment, credit limits, collection order, customer refunds, supplier credits, partial return allocation, cash shortfalls, outside-drawer authority, shift handover and reconciliation.|
|Inventory and finance|Base precision, scale tare, MRP policy, pack conversions, landed cost, cost layers, lot and serial allocation, expiry, damage, restocking disposition, reservations and how to resolve offline stock conflicts.|
|Controller and operations|Opening balances, chart of accounts, posting mappings, period close and corrections, segregation of duties, approval limits, offline operating limits, manual discount policy, audit retention and replay horizon.|

See [cash rules](../../frontend/docs/FINANCIAL_RULES.md) for signed examples and [invoice rules](../../frontend/docs/INVOICE_SNAPSHOT_RULES.md) for reprint limitations.

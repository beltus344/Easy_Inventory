# Financial posting and corrections

**Proposal subject to accounting approval.** Separate [simulated rules](../../frontend/docs/FINANCIAL_RULES.md), [snapshot behavior](../../frontend/docs/INVOICE_SNAPSHOT_RULES.md) and future authoritative postings. No filing or legal correctness is asserted. Every row below uses [one command transaction](CONCURRENCY_CONTROL.md) with successful audit, result and feed changes included. Any missing required policy, evidence or journal leg fails the entire operation.

## Phase 14.5 local receipt boundary

The only completed sale document is an internal, unnumbered receipt. A zero taxable amount and zero tax accompany the non-taxable gross total. The command freezes product, customer, business and tender summaries. An approved return adds separate records. No series, credit note, profit, cost, receivable or journal is created.

Example in paise for the approved local path. At 400 per kg, 1,500 g converts to 1.5 kg and costs 600. Cash tender of 1,000 returns 400 and increases the drawer by 600. At the same price 1 g costs 0.4 paise and is rejected. Splitting 600 into 200 retained cash and 400 manually recorded UPI adds only 200 to the drawer. Any physical return on the split remains unsettled.

See [operational rules](../backend-handoff/TRANSACTION_RULES.md#connected-register). The posting scenarios below remain proposals.

## Phase 14.5B refund evidence and approval gates

|Stage|Evidence in local connected mode|
|---|---|
|Request|The original site, receipt lines, quantities, batch or serial splits and requested condition identify the goods. Pending quantities and original tender amounts are reserved. No stock or money moves.|
|Independent decision|Decline releases both reservations. Approval restores the exact goods to the approved condition. The original receipt stays frozen. Expired goods cannot enter sellable stock.|
|Authorization|The decision records the reviewer and reason. A full cash-only refund also requires the cash refund grant. An approved electronic obligation records an amount owed. It gives no authority to send funds.|
|Execution and settlement|A full cash-only refund records one refund against the original payment and one negative drawer movement atomically with approval. Electronic and mixed returns have no execution path. Handover assigns responsibility only.|
|Verification|The original manual UPI or card remains unverified. No electronic payout, manual confirmation, failure event or external verification is recorded. These need an approved evidence source, unique execution reference, duplicate handling, failure review and settlement permissions.|

The payment view shows original allocated amount less active reservations and completed refunds. The remaining amount is a cap, never an instruction to pay. Only full returns can be submitted. An accepted handover leaves the original non-cash reservation outstanding.

### Partial allocation options for approval

For a synthetic sale of 1,000 paise with 400 cash and 600 UPI, consider a 333 paise return. These examples have no posting effect.

|Option|Consequence|
|---|---|
|Proportional by original tender|The raw shares would be 133.2 cash and 199.8 UPI. Requires a whole-paise residual rule, tie breaking, cumulative rounding and a final-return check.|
|Cash first|Would reserve 333 cash. This concentrates the payout on the drawer and requires an approved rule for insufficient physical cash.|
|Electronic first|Would reserve 333 UPI. This leaves an external settlement obligation and delays completion until evidence arrives.|
|Explicit reviewed choice|An authorized reviewer selects amounts within remaining original tender caps. Requires segregation of duties, reasons and controls against changing refund method.|

No option is selected. Approval must also address item discount and tax allocation, lot and serial selection, partial release of reservations, mixed-tender closure, external evidence and dispute handling. GST, statutory numbers, discounts, price overrides, credit and collections, costing and valuation, journals and supplier payables remain outside this local checkout.

## Phase 14.3 draft boundaries

The [connected API](../../backend/README.md#accounting-and-billing) implements configuration and drafts. All authoritative calculations and downstream postings described below still require approval.

- The existing fiscal year and each accounting period use inclusive start and exclusive end dates. PostgreSQL rejects overlapping periods across the single installation. Only open periods accept journal drafts. Closing requires a reason, current version and no unresolved journal drafts. Closure here locks a window. It does not certify reconciliation or close statutory books. No reopen, discard or automatic roll-forward operation exists.
- Journal lines have a debit or credit side and a positive whole-paise amount. Supported API amounts and each balanced side are bounded by 9,007,199,254,740,991 paise. Drafts require at least two eligible account identities and equal sides. There is no default mapping, control-account posting, balance, sale effect or journal posting API. A separate approval migration would be required to remove the database posting gate.
- A document draft has an internal UUID and a user-entered reference. A reference is never an issue number. Enter quantity in base units, a whole-paise unit rate and a nonnegative absolute line discount. Exact multiplication must produce whole paise and the discount cannot exceed gross. Fractional paise cause a validation error. Taxable value, tax components and payable amount remain unknown. Saving captures current SKU and classification evidence, including effective rate time if available. That evidence gives no determination of which rate legally applied on a backdated transaction.
- Scope a number series by financial year, type and either the business or a branch registration. Configuration starts at one and is inactive. A locked counter increments in the same transaction as a future immutable issue. Rollback restores the counter. Exhaustion fails closed. A template change has no effect on the counter. Never reset or recycle a committed number. Keep a cancelled issue and append a reasoned event or linked note after review. Investigate unexplained gaps and block allocation after a restore until reconciled. No automatic cancellation, gap filling, terminal reservations or statutory issue path is enabled.
- The internal estimate boundary locks the draft and relevant master-data writers, checks the number scope and would freeze a versioned envelope, layout, party addresses and line facts in the same commit. A database check prevents finalization. Independent triggers require a snapshot and reject changes to finalized headers, lines and snapshots. The test suite temporarily removes only the two transition gates inside a rollback-only transaction in `test_easy_inventory_dev` to exercise the remaining guards with synthetic records. The database owner can alter controls. Neither a content digest nor an application audit event establishes tamper-proof storage.

## Calculation evidence

Use bounded integer paise and exact decimal rates. The [client calculator](../../frontend/src/features/taxation/calculation.ts) adds applicable percentage points for customer, coupon, basket and line, validates total 0–100 and rounds the line discount once. Half-up on ₹50 at 0.57% gives 29 paise. For an exclusive line at 10,000 paise with 5% line and 5% basket discount, net is 9,000. Illustrative 18% tax gives 1,620 and due 10,620. Inclusive 10,620 at 18% contains 1,620. The existing formulas use net × rate / 100 exclusive and net × rate / (100 + rate) inclusive, rounded per line. Net of discounts includes tax only in inclusive mode. Store separate gross, effective discount, taxable, tax and payable. Require header totals to equal sums of frozen lines.

Today a normal invoice uses zero tax. The client splits local tax with truncation toward zero for CGST and the remainder for SGST, or all IGST interstate. For 5 paise this gives 2 and 3. Applying the split per line can differ from splitting a document total. Record component basis, applied policy version, jurisdiction and exact issue totals. Confirm split level, rounding, eligibility, HSN/SAC, exemptions, inclusive tax basis, coupons, place of supply, note rules and fiscal numbering before use. Reverse original signed components. Never recompute an old invoice with today's rates.

## Atomic boundaries

|Command|Effects and guards in the commit|
|---|---|
|Open shift / drawer event / close|One live operator, terminal, site and currency tuple. Bind authorized drawer. Opening is a custody count. Only positive, signed, reasoned manual movements under sufficient funds. Freeze expected, counted and variance together after pending-sales check. No silent variance write-off.|
|POS checkout or direct sale issue|Reauthorize cart, overrides, party, tender proof, shift, period, prices and stock. One sale, primary document, issue number, lines, discount allocations, taxes, snapshot, deductions, cost facts, payments, allocations, drawer evidence and balanced postings. Seal any shared cart. Print only after commit.|
|Nonposting issue|Quotation or proforma has direction zero, immutable snapshot and issue reference. No receivable, stock, tender or tax posting. Conversion issues a linked final document once. Block standalone credit/debit, cancellation or delivery movement until approved.|
|Receive PO|Lock approval and ordered quantities. Persist receipt and physical movements, valuation and any required goods-received clearing journal. Partial receipts leave remaining units open. No supplier payment or duplicate liability.|
|Post supplier invoice|Unique normalized external key, supplier, site, dates and tax evidence, lines with receipt matches, snapshot, approved clearing/variance entries and payable in one commit. Multiple partial receipts can feed one invoice and vice versa within caps. Never move stock again.|
|Collect / disburse|Lock obligations, compute residuals, validate method, evidence and authorized account. Insert unique tender, allocations, cash leg when applicable and journal in one transaction. A credit sale leaves a party obligation. Credit is never a tender.|
|Customer return|Lock issue, prior returns and settlements. Create linked opposing credit with original tax/discount amounts, return items, disposition moves, cost reversal, journal, offsets for outstanding and any authorized immediate refund. Track remaining refundable credit if settlement is separate.|
|Supplier return|Require original bill and receipt provenance, remaining entitlement and eligible units. Link supplier-side opposing document and returned lines. Reduce stock once, reverse approved taxes and cost, offset open payable and preserve residual supplier credit.|
|Refund / supplier reimbursement|Require approved return and matched original payment. Lock both caps. Insert opposite-direction tender, refund link, allocation against the opposing document, applicable cash leg and mirrored journal. No further stock effect. External uncertainty stays unsettled.|
|Stock adjustment, transfer or count|Commit authorized source and ledger legs with approved value and required expense, variance or inter-site journal. Within-site reclassification alone cannot manufacture income.|
|Manual journal / reversal|Validate open period, scope, approved accounts, control links, reason and authority. One immutable header and all lines. Counter-entry references original, swaps debits/credits and uses approved posting date. A corrected replacement is independently identified.|

## Settlement and reconciliation

Amounts are positive magnitudes. Documents with direction +1 represent receivables, −1 payables and 0 informational issues. Each allocation reduces the matching direction. Offsets consume equal opposite-document amounts with no cash movement. Open item = direction × (total − allocations − offsets). Derive party aging and reconcile to signed control accounts. A split of 6,000 cash and 4,620 verified UPI on 10,620 leaves zero. On approved credit with only 6,000 cash, 4,620 is due. A full return can offset that 4,620 and reimburse exactly the recorded 6,000. No proportional refund ordering is inferred. Reject partial returns and exchanges pending policy.

Cash expected = opening + signed distinct drawer movements. Only the Cash part of a split appears, exactly once. Outbound supplier payments and cash refunds reduce the relevant drawer. A later collection belongs to the collecting shift. Outside-drawer billing needs explicit authority and designation. Never infer a past shift for old records. Opening 5,000 + 6,000 cash − 1,000 withdrawal = 10,000 expected. Count 9,990 gives −10 variance, held for review. A manual custody event has no automatic revenue implication.

Proposed double-entry illustration for a 10,620 invoice in paise. Debit customer control 10,620, credit sales 9,000 and output tax 1,620. Collection debits the two authorized settlement accounts 6,000 and 4,620 and credits control 10,620. Post cost of goods against inventory at approved cost in the same checkout. For purchases, review receipt clearing, input eligibility and variance treatment before enabling. Sum positive debits and credits exactly in each journal. Derive trial balance, P&L, balance sheet and cash flow with approved account classification, opening balances and period closure. Reconcile physical stock/value, tenders/provider settlement, drawer, open items, tax and control accounts before close.

## Evidence and numbering

Lock the permitted year/namespace counter only for issue. Generate and increment within the transaction. Enforce one immutable prefix/namespace convention across template revisions. A changed template uses the same counter if the stream continues. Native [sequences may leave gaps](https://www.postgresql.org/docs/current/functions-sequence.html). Never recycle a committed number after void or restore. Keep local provisional IDs distinct until an approved offline series policy exists.

Snapshot seller and buyer names, addresses, registration, logo version, issued number/date, line labels, units, quantities, price/discount evidence, tax components, issue tenders, original balance and template version. Reprints and PDFs consume that version. Show subsequent settlements separately. Missing legacy evidence stays marked incomplete. Record disputes, cancellations, reprints and downstream notes as new events. Provider verification occurs outside the posting lock. An unknown response needs trusted reconciliation before posting or refund. Keep provider and tender event identities for deduplication. See [approval register](../phase-13/OPEN_DECISIONS.md).

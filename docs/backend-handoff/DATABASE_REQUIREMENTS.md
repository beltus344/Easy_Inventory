# Persistence requirements for integration review

This is an application requirements inventory. Physical database design, migrations, DDL and implementation require separate approval. The current [storage responsibilities](../database/README.md) continue to apply.

|Relationship or invariant|Required behavior and acceptance evidence|
|---|---|
|Installation → branches → warehouses and terminals|One self-hosted business. Set up once under installation authority. A warehouse must belong to the selected branch. Validate terminal pairing and site grants on every operation. Reject a foreign branch, site or operator even with a valid UUID.|
|Identity ↔ employees, site grants, devices|Account provisioning and staff profiles have different lifecycles. Unique device and mapped employee codes, deduplicated attendance events and audited assignment changes. Restrict personal information.|
|Category → subcategory, parent product → SKU variants|Stable codes and identity across edits and archives. Reject ambiguous aliases, duplicate SKU and cyclic parents. Preserve price, tax, unit and configuration history. A code is text.|
|SKU × site → balance and movement history|Each movement has a source and signed base quantity. Transactional transfer effects net to zero. Verify counts against a version. Keep archived history and nonzero balances visible. Additional lot, serial, expiry and reservation dimensions need approved rules.|
|Supplier → orders → receipts → purchase invoices|Cumulative receipts cannot exceed order quantities. Separate delivery references, taxes, discounts and lot facts. Preserve original commitments and reconcile supplier payments and return credits.|
|Customer or walk-in → checkout → invoice lines|Keep issue-time seller, site, customer, tax, currency, quantity, price, discounts, totals, number and tender snapshots. Current master records may change without changing a historical print. Preserve the provisional UUID and authoritative reference.|
|Document ↔ tender allocations → settlement or refund|Enforce one posting per payment ID. Respect customer and supplier direction, balance bounds and method. Link reversals to originals and guard cumulative refunded quantity and value. Separate provider evidence.|
|Shift → cash events|One applicable open drawer per operator, terminal, site and currency. Distinguish deposits, refunds, cash sales, disbursements and outside-drawer events. Preserve counted, expected and variance facts at close.|
|Ledger → journal → source document|Balance debits and credits in one currency, preserve source and reversal chains and lock closed periods. Confirm chart, opening balances and costing with accounting.|
|Command → durable outcome and audit|Unique operation identity, original payload comparison, durable effect references, server timestamps, version, reason, minimal change record and retry outcome. Keep deduplication evidence longer than offline retry and recovery windows.|
|Jobs and backups|Only committed effects may initiate downstream work. Verify repeat delivery, private exports, access expiry, restore fidelity, retention and disaster recovery before live operation.|

Amounts are signed integer paise in the current API. Preserve exact arithmetic and reject overflow across JSON and the browser. Preserve business dates in Asia/Kolkata and capture UTC instants with explicit offsets for authoritative events. Decide retention, numbering scope, backdating, rounding and privacy obligations before schema design. No PostgreSQL connection, server process or secret is needed in this phase.

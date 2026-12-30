# Two-developer implementation roadmap

**Future sequence after approval.** These are work packages within a future backend programme. Phase 13 ends at design. The DOCX's 32 weeks for two full-time developers was a planning estimate. Re-estimate after contract decisions, a working end-to-end pilot and measured hardware/VPS capacity. Do not restart completed frontend phases.

Backend owns schema, services, migrations, DRF authorization, audit and pytest. Frontend owns React feature adapters, forms, accessible error states, offline safety, Vitest and Playwright. Both agree a versioned contract, synthetic fixtures, negative examples and rollback before each slice. Work on separate reviewed branches. Keep MSW as an isolated development target. Use the [migration graph](../database/MIGRATION_STRATEGY.md) for FK ordering. A dependency on later approval blocks live posting even when a screen is available for synthetic tests.

|Step and dependency|Backend responsibility|Frontend integration checkpoint|Joint exit evidence|
|---|---|---|---|
|1 Foundation · approval|Lock runtime, settings, CI, schema generation, typed errors and request IDs|Freeze v1 examples and model sync identities and exact money|Schema diff, secret scan and old-client gates|
|2 PostgreSQL · 1|Private roles, UTC, migration and backup plans, concurrency harness|Define test data mapping and restore fixtures|Clean isolated test database and restore rehearsal|
|3 Custom user · 1–2|Configure user before first migration, roles and audit|Map identity and role DTOs|Clean install and no default password|
|4 Authentication · 3|Sessions, CSRF, revocation, rate limits and permissions|Bootstrap, recovery, expired session and locked queue|Eight roles, direct URLs, denied API and cross-user tests|
|5 Business setup · 4|Installer claim, singleton, registration and fiscal defaults|Bind existing wizard to protected setup|Two setup attempts, only one owner|
|6 Locations · 5|Shop, warehouse and terminal grants, generation and guards|Replace browser identity assumptions, expose authorized zero stock|Cross-branch denial and terminal replacement|
|7 Products · 6|SKU, barcodes, taxonomy, customer-ready lists, tax identity and catalog feed|Preserve parent edits, labels, weighted units, CSV preview|Duplicate SKU, exact scan, cyclic parent and POS refresh|
|8 Inventory · 7|Source identities, ledger, valuation gate, count and transfer guards|Use versions and show stale edits and movement history|Last-unit race, transfer conservation, damage and archive|
|9 Purchasing · 8|Party core, approvals, partial deliveries, bill matching, clearing rules|Separate receipt and invoice and show supplier statement|Reject repeated delivery and double billing|
|10 Customers · 7, 9|Addresses, pricing, credit control and open items|Scoped selection and minimized cache|Contact isolation, price and credit cases|
|11 POS and sales · 8–10|Drawer, checkout, replay, full returns and posting skeleton|Integrate cart, split tenders, hold/resume and provisional receipt|Crash, duplicate cart, shift closure and concurrent tills|
|12 Billing and payments · 11|Issue, verification, linked corrections, balances and PDF|Reprint immutable snapshots, show uncertain payments and payable status|A4/A5, thermal layouts, failed print, exact allocations and refund caps|
|13 Offline sync · 6–12|Grant, status, feed, tombstones, review and recovery|Adapt v2 records without resets, test reconnect, old clients and worker updates|Lost reply, quota, stale tab, delayed conflict and restore drills|
|14 Accounting and GST · 9–13|Complete controlled chart, periods, postings, approval fixtures and tax reports|Show only validated financial reports and totals|Accountant review, balanced posting, tax and inventory reconciliation|
|15 Employees and attendance · 4, 6|Private HR, effective mappings, device event dedupe and correction|Self view and simulated events|Duplicate, overnight, privacy and unknown-device cases|
|16 Reports and notifications · 14–15|Cutoff selectors, worker queues, exports, summaries and alerts|Dashboard, inbox, job progress and secure downloads|Scope totals, CSV safety, replay and queue outage|
|17 Hardware · 11–16|Grant paired local capabilities and audit outcomes|Wedge scanner, print, drawer, scale and biometric adapters|Actual device matrix, repeated pulse prevention and paper loss|
|18 Security and production acceptance · 1–17|Harden images, recovery, monitoring, load tests and cutover runbook|Responsive and accessibility sweep, stale shell rollback, privacy|Staging restore, permissions, multi-terminal pilot and independent release approval|

Design offline and accounting invariants in step 1. Build the minimal blocking journal, tax, settlement and idempotency primitives **before** any affected posting in steps 8–12. Steps 13 and 14 complete the wider workflows. Never release an interim unbalanced checkout. Test PDFs and virtual devices before procuring actual hardware. Keep industry extensions in the [deferred matrix](../../frontend/docs/phase-12/INDUSTRY_FEATURE_MATRIX.md).

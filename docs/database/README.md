# Data ownership and persistence

## Phase 13 design

Start with the [database architecture](DATABASE_ARCHITECTURE.md), [field dictionary](DATA_DICTIONARY.md), [ER diagrams](erd/README.md) and [all foreign keys](erd/RELATIONSHIPS.md). Review the [constraints](DATABASE_CONSTRAINTS.md), [indexes](INDEXING_STRATEGY.md), [inventory ledger](INVENTORY_LEDGER_DESIGN.md), [financial transactions](FINANCIAL_TRANSACTION_DESIGN.md), [concurrency](CONCURRENCY_CONTROL.md) and [migration sequence](MIGRATION_STRATEGY.md) before approving implementation. No server schema exists yet.

## Running frontend

[EasyInventoryDB](../../frontend/src/offline/database.ts) is the browser's local Dexie database. Version 2 keeps the 15 version 1 stores and adds queue and log indexes. [Startup](../../frontend/src/main.tsx) opens it automatically when offline support is enabled. No URL, database user or installation script is involved. Development uses a separate [EasyInventoryMockService](../../frontend/src/mocks/state.ts) for synthetic server state.

A loaded session can record a sale offline. Reopening protected data requires session verification. Preserve the origin, browser profile, original operator and transaction IDs. Use the [offline lifecycle](../../frontend/docs/OFFLINE_ARCHITECTURE.md) and [recovery procedure](../../frontend/docs/DATA_RECOVERY.md) for upgrades and interrupted work. A workspace export and a pending-sales recovery package have different purposes.

## Proposed PostgreSQL ownership

Use one PostgreSQL database for the Django modular monolith. Each domain owns its records, constraints and migrations. Do not map the browser stores one-to-one into server tables. A client cache can contain projections, duplicated descriptions and records awaiting verification.

|Area|Server responsibilities to agree before implementation|
|---|---|
|Identity, sites and terminals|Operator role, permitted branches and warehouses, terminal enrollment, session scope and revocation.|
|Catalog and stock|SKU identity, distinct location balances, paired transfers, stock movements, reservations and the [archive policy](../../frontend/docs/INVENTORY_VALUATION.md).|
|Checkout and billing|Stable transaction UUID, durable idempotency result, approved document number, immutable [issue facts](../../frontend/docs/INVOICE_SNAPSHOT_RULES.md), linked reversals and customer balance.|
|Cash and accounting|Integer paise, currency, authorized drawer movements, matched tenders, counted variance, journals and posting periods. Review [financial rules](../../frontend/docs/FINANCIAL_RULES.md).|
|Staff and audit|Least necessary employee fields, device mappings, duplicate-safe attendance events, access restrictions, retention and protected activity history.|

### Proposed transaction boundary

For a checkout, authenticate the actor and terminal, verify scope, check the original command UUID and payload, lock affected drawer and stock records, validate price, tax and availability, and commit the invoice, movements, tenders, accounting effects and idempotency outcome together. A retry with the same content returns the committed result. Reusing the same ID with changed content produces a conflict for review.

Publish asynchronous work only after commit. Redis may broker jobs or cache derived reads. Celery jobs must tolerate retries without duplicating effects. PostgreSQL remains the durable record of accepted commands. Require tested restore procedures, reconciliation totals and offline replay after recovery before processing real records.

No server schema or migration is included. Open decisions include invoice numbering, costing changes, partial refunds, period closure, retention and supervised reassignment of pending sales.

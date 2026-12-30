# Schema and data transition

Proposed sequence only. No production data source is assumed. Do not seed an installation with demo users, sales, credentials, balances or sequences. Preserve [EasyInventoryDB v2](../../frontend/src/offline/database.ts) and the [current development mock](../../frontend/src/mocks/state.ts) as separate local stores.

## Future database graph

1. Choose a supported PostgreSQL release with native NULLS NOT DISTINCT and an approved Django/driver combination. Review extensions, collation, timezone, constraint naming and database roles. Define AUTH_USER_MODEL before initial migration. Put app_user in accounts 0001, then role and session structures. Seed versioned permission codes without business credentials.
2. Apply business, then access and synchronization. Create the ledger of commands before its dependents. Audit and operations can then reference commands. Grant terminal identity before enabling offline capture.
3. Taxation precedes catalog. Parties depends on pricing. Purchasing and POS can follow. Billing owns common issue structures and depends on parties, catalog and tax. Sales links billing and POS. Matching links billing to purchasing. Inventory references purchase and document lines. Accounting follows billing, payments follows accounting and sales. People and devices precede attendance. Reports adds no schema.
4. Within each app create referenced models before dependents, add self-links and validate cross-app safeguards after both sides exist. Keep runtime orchestration out of migration imports. Seed approved dictionaries by stable codes with reversible, replay-safe data steps. Bootstrap one business only through the restricted installation procedure.

This is an FK ordering, independent of the [feature delivery sequence](../architecture/BACKEND_DEVELOPMENT_ROADMAP.md). For instance the document identity and source line schema must exist before stock movements can reference documents, even if the billing screen switches later.

## Release practice

- Expand with compatible nullable columns or parallel structures. Assess rewrite size, lock duration and disk first. Build large indexes concurrently in separate non-atomic steps where supported. Use staged validation of eligible checks/FKs. Detect invalid indexes and record restart points.
- Backfill in deterministic key ranges with bounded transactions, immutable source manifest and checkpoints. Reconcile counts, duplicates, orphans, local dates, party totals, journal sums and stock hash totals. Validate, enforce required constraints, switch readers and finally retire old fields only after rollback and old-client windows close.
- Rehearse clean build, prior snapshots, interrupted backfill, duplicate run, old/new readers, fixtures, denials, concurrent writers and isolated restore using PostgreSQL. Test reversibility against populated data. Never automatically reverse a destructive accounting migration. See [release recovery](../architecture/COOLIFY_DESIGN.md).

## Existing frontend and any approved opening data

1. Inventory data sources and active profiles with the operator. Distinguish synthetic fixtures, unsent local transactions and reviewed real opening evidence. Export pending records securely. Preserve original installation, terminal, operator, location, shift, business date, UUID, lines, payments and retry metadata. Obtain explicit legacy-to-server ID mapping. Do not infer a branch from its label or first warehouse.
2. Stage validated masters before opening quantities. Reject duplicate codes, inconsistent units, negative balances, missing cost authority and mismatched opening books. Import each approved opening once through controlled posting. Never count both a reconstructed history and an opening for the same period. Keep missing invoice facts visibly unknown.
3. Keep v1 readers during transition. The existing Dexie upgrade retains stores and adds queue/log indexes. Future additive changes require fixtures at both versions, cross-tab closure handling, size/quota checks, crash recovery and reconciliation of pre/post pending UUIDs, lease states and acknowledgments. Preserve the origin and defer disruptive service worker updates. Never clear the database.
4. Reconcile known server outcomes before submitting any old sale. Use [explicit compatibility handling](../architecture/OFFLINE_SYNC_DESIGN.md). Compare queue count, totals by tender, local reservations and issued receipts before disabling v1. Stop writes and retain status/recovery access on mismatch. No legacy conversion was performed in this phase.

# Easy Inventory backend design

One self-hosted installation serves one business on the existing Coolify VPS. Multiple users, branches, warehouses, terminals and paired devices share one authoritative PostgreSQL database. No tenant selector, public registration, subscription lifecycle or cross-business routing. Retail shops and supermarkets are the first acceptance target.

## Boundaries

```text
Operator → React PWA ── same-origin HTTPS /api/ ─→ Django + DRF
             │                                     │
             ├─ Dexie / EasyInventoryDB v2          ├─ selectors → authorized reads
             │   frozen offline sale and retry     └─ posting service → one PostgreSQL commit
             └─ local paired bridge → devices                              │
                                                               job intent and change feed
                  one Beat → dispatch via private Redis → Celery workers ──┘
                                                              │
                                                      private media and reports
```

- Preserve the [React features](README.md), strict TypeScript, central Axios client, TanStack Query, Zod, local POS stores, PWA and isolated development mocks. A service worker may cache the static shell. Revalidate identity and data before showing protected content. Production needs no browser database connection string.
- Django and Django REST Framework run as one modular monolith. Views bind authenticated actors and parse explicit input. Selectors apply authorization before search, aggregates or pagination. An application service owns each command transaction. Domain services validate typed facts under locks. Serializer output excludes unauthorized data even if the UI hides it. [Applications](DJANGO_APP_STRUCTURE.md) share a release and database.
- PostgreSQL owns identities, pricing, stock, payment evidence, issues, audit, reconciliation and durable command results. [The database model](../database/DATABASE_ARCHITECTURE.md) distinguishes ledgers, counters and projections. Critical checkout and posting never depend on a worker completing. [Redis and Celery](REDIS_CELERY_DESIGN.md) receive only recoverable jobs.
- The web deployment has no direct access to store USB, LAN devices or raw biometrics. Use the [hardware bridge](HARDWARE_BRIDGE.md). Trigger printing after a PostgreSQL commit or durable provisional local sale. Printer failure cannot reverse the sale. Explicitly mark reprints. A drawer pulse requires independent authority and device deduplication. Verify trusted payment status independently of display or bridge success.

## Integration boundaries

|Today|Required transition|
|---|---|
|Development business wizard, local owner and seeded roles|Restricted initial owner claim and singleton initialization. Preserve branding separately from seller identity. [Security design](AUTHENTICATION_DESIGN.md)|
|Single browser terminal label and selected location|Paired terminal generation, multiple allowed sites, verified branch and warehouse rights, shift-bound cash. Treat a selector as a filter.|
|String Row collections, position-based settings and revisioned workspace|Resource-specific DTOs and authoritative commands. Freeze [v1 evidence](../api/API_DATABASE_MAPPING.md) and approve [changes](../api/API_CONTRACT_REVIEW.md) before switching.|
|Browser queue and simulated successful tenders|[Replay-safe submission and explicit conflicts](OFFLINE_SYNC_DESIGN.md). Never infer settlement from being online.|
|Local dashboards and mock finance|Authorized read models with explicit currency, business dates, cutoff and coverage. Reconcile sales with returns, purchases with receipts, taxes with documents and cash with posted tenders. Omit unauthorized totals instead of returning misleading zeros.|

Reports must cover today/month/period sales and purchases, recent activity and charts, product and customer counts, low/zero stock, inventory valuation, warehouse, statements, payment and cashier breakdowns, expenses, profit, GST and attendance. Use shared date and branch filters plus independent export permission. Financial and valuation outputs remain unavailable without approved mappings. Alert users about missing scope and incomplete periods.

The historical diagrams are reconciled in the [source comparison](../phase-13/REQUIREMENTS_RECONCILIATION.md). See [release topology](COOLIFY_DESIGN.md) and [sequence of work](BACKEND_DEVELOPMENT_ROADMAP.md). No server has been initialized.

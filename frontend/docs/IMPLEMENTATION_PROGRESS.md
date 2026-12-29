# Implementation checklist
Start state was an empty directory without Git history or a database migration in source. See ARCHITECTURE.md for the dependency plan, route matrix and schema. The gate for each phase is relevant tests, strict type checking, lint, production build and review of limitations.

- [x] 1 Foundation, dependencies, design, configuration, API and storage plan
- [x] 2 Login, permissions, protected layouts, development identities
- [x] 3 Dashboard, charts, tables, forms, filtering
- [x] 4 Products, inventory, transfers, warehouses and branches
- [x] 5 Trading partners, purchases and payments
- [x] 6 POS, invoices, tax, shifts, returns and receipts
- [x] 7 Local transactions, retry and conflict handling, PWA
- [x] 8 Accounts, staff and attendance
- [x] 9 Reports, settings, hardware simulators
- [x] 10 Browser and production verification, deployment guide

## Phase checks and outstanding work

### Phase 1
Strict compiler, lint, two tests and production build passed after correcting the local font path. Locked dependencies, shadcn/ui Button and Radix dialog, typed brand and environment, Indian money/date helpers and design tokens are in place. The worker and database implementation follow in phase 7.

### Phase 2
Six tests, typecheck, lint and production build passed. Added protected route and capability tests, four layouts, profile and password flows. Removed a lazy demo chunk discovered in the first build and added a production leak check. Real authentication requires the Django endpoints. Mock password changes are held only in memory. End-to-end login follows with browser testing.

### Phase 3
Seven tests, typecheck, lint and build passed. Headless Chrome verified the login and dashboard after fixing search initialization. Query workspace, reusable table, forms and filters, role summaries, trend and collection charts, location filtering and alerts are wired. The snapshot contract suits test data. Larger deployments should page on the server.

### Phase 4
Nine unit/component tests and two Chrome scenarios passed with compiler, lint and production build. Verified creation, editing and reload, navigation restrictions, import validation and paired stock moves. Products use a separate SKU per variant or batch. CSV import accepts the documented simple six-column format.

### Phase 5
Ten tests, strict checks, lint and build passed. Added supplier and customer ledgers, wholesale pricing configuration, orders, invoicing, receiving, full returns and simulated balance settlement. The receiving test checks tax and repeat receipt rejection. Purchase documents currently contain one SKU each and support full receipt or reversal.

### Phase 6
Twelve tests, typecheck, lint and build passed. Chrome verified cashier shift, barcode entry, split payment and four print widths. Shared pricing, discounts, tax modes, shifts, cart holds, documents, returns, history and browser printing are implemented. Refunds cover the whole sale. Simulated payments only. Durable carts and offline posting are gated separately in phase 7.

### Phase 7
Fourteen unit/component tests, lint, typecheck and production build passed. Three targeted Chrome scenarios passed including offline checkout, reconnect acknowledgment, and offline reload of the production login shell. Rollback, duplicate prevention, pending stock overlay and acknowledgment matching are covered. Offline sales require an existing signed-in session and an open shift. A cold start needs the API for authentication. Never clear terminal storage with pending work.

### Phase 8
Sixteen tests, typecheck, lint and build passed. Added debit/credit postings, illustrative financial statements, staff profiles, device mapping, self-service and attendance. Tests verify equal debits and credits, balance-sheet equality and IST working hours. One same-day 09:00–18:00 shift per person. Financial statements exclude opening balances and require backend validation.

### Phase 9
Eighteen tests, typecheck, lint and build passed. All admin routes fit at 375px, employee self-service persisted and the settings scenario verified a simulated scale and changed cashier permission on next login. Corrected a test race by waiting for sign-out to finish. Added scoped reports and CSV export, business and print configuration, roles, audit, JSON backup download and hardware simulation. No real bridge, scheduled backup or device is connected.

### Phase 10
The clean npm ci, strict type checking, ESLint, Prettier and production build passed. Vitest ran 20 tests across 9 files. Playwright ran 11 Chrome scenarios together, including role restrictions, recovery, product edits, simulated checkout, receipt sizes, cold offline shell, reconnect sync, all 18 admin routes at 375px, employee self-service, permissions, purchase settlement and invoice reversal. After the final date formatting change, all four affected browser checks for products, receipts, purchases and the production PWA passed again. The service worker precaches 41 entries, about 1.38 MiB. Vendor splitting kept the largest JS chunk below 500 kB. Production output was checked for development identities.

## Pending integration and known limitations

- Connect the documented Django contracts, enforce authentication and authorization server-side, reconcile provisional invoice numbers and validate financial, tax and stock rules before live use.
- The development snapshot and its role-scoped mock state are intended for functional testing. Load testing, live payments, real device connections, physical printer validation, accounting certification, scheduled backups and server-side restore remain outside this frontend.
- A cold start requires server session verification. Pending transactions stay on the original device and must be synchronized by their operator. Changes that affect pending stock, payments or shift closure require resolution of the affected transactions.
- One SKU per purchase, distinct stock records per batch or variant, whole-document reversals and a single daily attendance shift are the current workflow assumptions. See README.md for details.
- npm reported deprecation notices for ESLint 9 and glob 11 and skipped optional dependency install scripts under its local policy. All checks ran successfully without enabling them. Reassess tool versions during dependency maintenance.
- No backend was created and no deployment was performed. Follow DEPLOYMENT.md when integration and deployment have been approved.

### Environment and startup verification

The checked-in environment files cover all 14 public variables. Vite and the browser use the same Zod validation. Vite rejects unexpected public keys before bundling and reports key names without their values. When offline support is enabled, startup opens EasyInventoryDB before rendering the login screen. Existing store definitions and pending transactions are preserved.

Type checking, lint, 27 Vitest tests, the production build and four targeted Chrome scenarios passed. The browser scenarios covered pre-login database initialization, mock login, simulated hardware, offline sales and production PWA authentication isolation. The resolved Vite development and production flags were checked separately.

### Phase 11 · Frontend stabilization

29 December 2026. Stages A–G, I, J and K completed for the frontend. H improves all eight reviewed modules, with live and policy-dependent operations still partial. The production release gate remains open. No backend implementation or deployment.

- **A–D** · Reconcile drawer cash and collection by operator, terminal, site, shift and currency. Preserve immutable issue facts and flag legacy gaps. Keep stocked archives in valuation and block new archives with a balance. Require unique exact scans.
- **E–G** · Preserve local ownership, guard affected changes, and migrate all 15 EasyInventoryDB stores to v2 in place. Coordinate tab dispatch with leases, verify original payments and acknowledgments, minimize caches on sign-out and add reviewed recovery imports.
- **H–I** · Improve document and reversal state, payments, GST and ledger projections, simulated device mapping, mock audit filtering, session alerts, mobile checkout, product layouts, chart labels and Backup access.
- **J** · Retain the mock workspace API, validate compatibility responses, isolate production flags and document a proposed DRF transition.
- **K** · ESLint, strict TypeScript, 63 Vitest tests, production build and all 18 Playwright tests passed. Preserved 27 supplied unit/component and 11 supplied browser tests. Saved 15 comparison screenshots.

Read the [consolidated change report](phase-11/CHANGE_REPORT.md), [regression results](phase-11/REGRESSION_TEST_REPORT.md), [backend readiness proposal](phase-11/BACKEND_INTEGRATION_READINESS.md) and [remaining limits](phase-11/REMAINING_LIMITATIONS.md).

## Phase 12 · 29 December 2026

**Conditionally accepted for backend integration.** The [plan](phase-12/PLAN.md) and [acceptance report](phase-12/FRONTEND_ACCEPTANCE_REPORT.md) cover the approved baseline, defects, private mock installation, catalog and CSV, Code 39, weighted POS, purchasing, financial precision, domain checks, recovery and performance. Node 26.15.1 LTS was tested with npm 11.21.3. The existing application lock graph and EasyInventoryDB v2 schema remain intact.

The [final checks](phase-12/FINAL_TEST_REPORT.md) passed 90 unit/component and 30 browser cases including all original 81. See the [original requirements](phase-12/REQUIREMENT_TRACEABILITY_MATRIX.md), [feature gaps](phase-12/FEATURE_GAP_REPORT.md), [industry scope](phase-12/INDUSTRY_FEATURE_MATRIX.md), [performance](phase-12/PERFORMANCE_REPORT.md), [offline evidence](phase-12/OFFLINE_STRESS_TEST_REPORT.md), [security review](phase-12/SECURITY_REVIEW.md), [release blockers](phase-12/REMAINING_LIMITATIONS.md) and [integration package](../../docs/backend-handoff/README.md). The API and persistence requirements are proposals. Phase 13, backend development and deployment remain outside this approval.

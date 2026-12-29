# Phase 11 | Stabilization log

The workspace has no Git metadata. A checksum inventory was taken before editing. The existing MSW, workspace query, 15 local stores, React routes and supplied tests remain the baseline. This phase includes frontend simulations only. No deployment or backend implementation.

## Implementation plan

|Stage|Plan before changing the affected area|
|---|---|
|11A|Trace sales, settlement, refunds and close. Use one scoped drawer projection and explicit cash events.|
|11B|Freeze issuance facts and print configuration. Mark missing historical information.|
|11C|Share location valuation and block stocked archives. Keep movements and legacy stock visible.|
|11D|Require unique exact scans and pin a valid selling location.|
|11E|Separate queue ownership, terminal visibility and shift blockers.|
|11F|Migrate IndexedDB additively. Coordinate replay, classify failures and verify acknowledgments.|
|11G|Minimize caches and add storage diagnostics and validated recovery.|
|11H|Tighten the eight partial modules using existing simulations and permission boundaries.|
|11I|Refine the register, tables, settings, chart accessibility, dialog and mobile layout.|
|11J|Specify proposed DRF commands and staged migration. Retain working mocks.|
|11K|Run regression and production checks, inspect six viewport sizes and report residual limits.|

Each stage runs lint, typecheck, Vitest, build and Playwright for affected workflows. The last run covers all browser scenarios. See [verification](REGRESSION_TEST_REPORT.md).

## 11A

Ledger omitted the operator and shift. Reuse a scoped payment identity throughout checkout, refunds, supplier and customer settlement. Store separate reasoned cash events with the shift. Keep existing shift-free billing as an explicit outside-drawer channel.

## 11B

Preview reads current business and customer data. Capture only the fields needed for issuance alongside the existing sale row and render that frozen payload. Label legacy records and provisional numbers explicitly.

## 11C

Inventory excluded archived SKUs while Reports included them. Share valuation by site ID and prevent new archives with remaining balances in the UI and mock transaction handler.

## 11D

The suffix handler used the first filtered row on a miss. Keep product search for manual selection, resolve only one exact active barcode on Enter or Tab and validate the register site. Preserve first-use branch behavior, pin it visibly for the session and use the latest cart for repeated scans.

## 11E

The write guard counted all queue rows. Scope transaction ownership to installation, terminal, operator, selling site and shift. Reserve stock across operators but show receipt details to the owner only.

## 11F

The original running flag was per tab. Retain all 15 stores, migrate queue metadata in a Dexie upgrade, claim orders atomically, compare returned business content, and commit acknowledgment logs with removal. Surface owner retries and restricted stale-lease recovery.

## 11G

The terminal copied whole customer rows and settings and retained catalogs on logout. Minimize those projections, keep pending transactions, expose storage health and add a validated same-owner recovery package with a manual review state.

## 11H

Billing used one shared list for history and estimates, settlement could outlive a full reversal, and device identity and role checks were loose. Add reasoned full returns, payment and document states, validated tax, journal and device inputs, scoped activity and actionable stock alerts. Keep partial allocation, filing and physical device operations unavailable pending approved rules and services.

## 11I

Previous captures showed a 16 px remove target, hidden checkout, weak chart contrast, a 938 px table on a phone and clipped settings. Keep desktop composition, move the existing checkout into a fixed phone summary, adapt product rows, and check focus and contrast across six widths.

## 11J

Keep Axios and the workspace adapter. Validate identity, row shapes and monotonic revisions at the boundary. Announce successful commits to other open tabs without broadcasting records. Propose resource and command contracts separately from the current mock surface.

## 11K

Exercise cash collection, reprinting, archival, account handoff, simultaneous browser tabs and worker separation in Playwright. Run the full suites, inspect captures and compare the original tests with the baseline.

## Consolidated results

The frontend corrections cover the five reproducible transaction defects. [Regression evidence](REGRESSION_TEST_REPORT.md) includes the exact inventory and drawer scenarios. **C2 is still a release blocker.** No live authentication, payment verification, authoritative posting service or deployment is included. The app remains a development simulation.

|Stage|Outcome|Boundary|
|---|---|---|
|11A complete|`payments/cash.ts` supplies shared drawer identity, settlement, movements and reconciliation. Sales, refunds, collections, split tenders and Cashiers report use it. Counts save variance and outcome.|[Cash rules](../FINANCIAL_RULES.md). Existing shift-free billing stays outside drawer. Historic unassigned collections need review.|
|11B complete|`billing/snapshot.ts` freezes issue metadata with the immutable sale row. Preview retains original tenders, line totals and identity. Mock service refuses posted edits.|[Snapshot rules](../INVOICE_SNAPSHOT_RULES.md). Legacy identity gaps are labeled. PROVISIONAL references are display-only.|
|11C complete|`inventory/valuation.ts` supplies site-level inventory, warehouse, dashboard and report data. UI and MSW block stocked archival. Historical units retain cost and movements.|[Valuation](../INVENTORY_VALUATION.md). Current unit purchase cost remains the estimate.|
|11D complete|`pos/scanner.ts` separates exact scanner resolution from manual tile filtering. Invalid or duplicate codes do not change quantity. Enter/Tab, F2, F4 and visibly selected stock site are handled.|Check site on first use. Branch and warehouse have separate balances. Hardware timing remains unverified.|
|11E complete|`offline/ownership.ts` and the workspace projection separate personal receipt details from shared stock reservations. Only overlapping writes wait.|One installation per profile. No owner reassignment or server authorization.|
|11F complete|`offline/sync/dispatch.ts` and Synchronization add leases, status and error detail, owner retries, acknowledgment log, administrator release of expired work and exact tender comparisons.|[Offline architecture](../OFFLINE_ARCHITECTURE.md). Long suspension and multiple terminals still require server idempotency.|
|11G complete|`privacy.ts` minimizes startup and logout caches. `RecoveryPanel.tsx` and `recovery.ts` add persistence diagnostics, versioned export, validation, duplicate checks and atomic recovery.|[Recovery procedure](../DATA_RECOVERY.md). Same installation, terminal and operator only. Protect confidential files.|
|11H partial|Added `ReturnAction`, `AuditLog`, attendance device validation, site alerts, document status, payment routing, GST summaries, trial totals and permission guards. Corrected new mock purchase totals.|[Eight module boundaries](REMAINING_LIMITATIONS.md) and [permissions](../PERMISSION_MATRIX.md). Partial refunds, statutory financial operations, verified devices, provider callbacks, durable notifications and protected audit trails remain open.|
|11I complete for tested widths|Fixed mobile checkout strip and cart jump, 44 px cart targets, compact product rows, dark chart labels, semantic status badges, accessible Backup navigation, focus return and network feedback.|See comparisons below. Physical device and full accessibility acceptance remain open.|
|11J complete as a proposal|`api/contracts.ts` validates identity, workspace shape and revision. Other tabs receive a refresh signal without row data. Production disables both development switches.|[Compatibility and proposed contracts](../API_CONTRACTS.md), [migration sequence](BACKEND_INTEGRATION_READINESS.md). No backend approval or integration is implied.|
|11K complete|Verified the original and added suites. Tested malformed imports, omitted payment rows and quota failures. Restricted bulk retry and added a guard against checkout after drawer closure.|[Verification](REGRESSION_TEST_REPORT.md) describes measured coverage. External acceptance remains open.|

### Data and API migration

EasyInventoryDB upgrades v1 → v2 in place. All 15 stores retain their keys. The queue gains `[installation+terminal+operator]`, `shift` and `until` indexes. Logs gain `[operator+date]`. Upgrade derives missing owner scope from existing records and local terminal identity. Site hierarchy resolves with the next catalog. Sales, original UUIDs, retry metadata and drafts survive the upgrade. Separate startup and sign-out cleanup removes disposable catalog data. No installation reset or external database is needed.

Development keeps the versioned workspace query, batch mutation and sync endpoints. Sync includes owner scope and a stable idempotency UUID. Sale rows carry frozen issuance data. Later settlements are distinct from the original tender list. The phased DRF proposal separates resource reads from transactional commands. PostgreSQL must own durable decisions, with optional Redis coordination and Celery work after commit.

### Visual comparison

The original audit captures remain in their original directory. Current captures use isolated fixture data. The historical and new viewport heights and simulated dates can differ. A screenshot shows the visible state only.

|Area|Audit|Phase 11|What to inspect|
|---|---|---|---|
|Sign in|[Before](../audit/screenshots/01-login.png)|[After](screenshots/01-login.png)|Development identity and brand|
|Overview|[Before](../audit/screenshots/02-dashboard.png)|[After](screenshots/02-dashboard.png)|Navigation, metrics and charts|
|Product table|[Before](../audit/screenshots/03-products.png)|[After](screenshots/03-products.png)|Action density|
|Stock|[Before](../audit/screenshots/04-inventory.png)|[After](screenshots/04-inventory.png)|Distinct low and empty states|
|Register|[Before](../audit/screenshots/05-pos.png)|[After](screenshots/05-pos.png)|Pinned site and two-unit cart|
|Settings|[Before](../audit/screenshots/06-settings.png)|[After](screenshots/06-settings.png)|Backup accessible from the section list|
|Product form|[Before](../audit/screenshots/07-add-product.png)|[After](screenshots/07-add-product.png)|Form spacing, close and focus controls|
|Phone register|[Before](../audit/screenshots/08-pos-phone.png)|[After](screenshots/08-pos-phone.png)|Checkout and total in the first viewport|
|Dark overview|[Before](../audit/screenshots/09-dashboard-dark.png)|[After](screenshots/09-dashboard-dark.png)|Readable chart ticks|
|Tablet inventory|[Before](../audit/screenshots/10-inventory-tablet.png)|[After](screenshots/10-inventory-tablet.png)|Status text, icons and spacing|
|Phone catalog|[Before](../audit/screenshots/11-products-phone.png)|[After](screenshots/11-products-phone.png)|Price, SKU, units and details per row|

Additional register captures cover [360 px](screenshots/15-pos-small.png), [768 px](screenshots/14-pos-tablet.png), [1024 px](screenshots/13-pos-compact.png) and [1920 px](screenshots/12-pos-wide.png). The phone and desktop comparison captures cover 390 and 1440 px.

### Recommended next phase

Review and approve the proposed contracts and financial decisions. Then authorize an integration slice covering server sessions, permissions, scoped product reads, checkout, drawer settlement, return and replay. [Open work](REMAINING_LIMITATIONS.md) lists the release gates.

## Modified files by stage

Paths are relative to `frontend/`. With no Git metadata, SHA-256 comparisons cover 115 original files. 45 were edited and 51 added, including 15 PNG captures. No baseline file was removed. The 11 original test files, four environment files, package manifest and lockfile match their starting checksums. The baseline excludes dependencies, build/test output and the earlier audit directory.

The first stage that adds a file marks it **new**. Later entries indicate further edits. The screenshot comparison above lists each image. The stage logs include changes to this report.

### 11A

- Source · [`src/features/payments/Ledger.tsx`](../../src/features/payments/Ledger.tsx), [`src/features/payments/cash.ts`](../../src/features/payments/cash.ts) **new**, [`src/features/pos/Shift.tsx`](../../src/features/pos/Shift.tsx), [`src/features/pos/Terminal.tsx`](../../src/features/pos/Terminal.tsx), [`src/features/reports/Reports.tsx`](../../src/features/reports/Reports.tsx), [`src/features/sales/transactions.ts`](../../src/features/sales/transactions.ts), [`src/mocks/handlers/data.ts`](../../src/mocks/handlers/data.ts), [`src/offline/identity.ts`](../../src/offline/identity.ts) **new**
- Tests · [`tests/cash.test.ts`](../../tests/cash.test.ts) **new**
- Documentation · [`docs/FINANCIAL_RULES.md`](../../docs/FINANCIAL_RULES.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md) **new**

### 11B

- Source · [`src/features/billing/Preview.tsx`](../../src/features/billing/Preview.tsx), [`src/features/billing/snapshot.ts`](../../src/features/billing/snapshot.ts) **new**, [`src/features/sales/transactions.ts`](../../src/features/sales/transactions.ts), [`src/features/settings/Settings.tsx`](../../src/features/settings/Settings.tsx), [`src/features/taxation/calculation.ts`](../../src/features/taxation/calculation.ts), [`src/mocks/handlers/data.ts`](../../src/mocks/handlers/data.ts)
- Tests · [`tests/snapshot.test.ts`](../../tests/snapshot.test.ts) **new**
- Documentation · [`docs/INVOICE_SNAPSHOT_RULES.md`](../../docs/INVOICE_SNAPSHOT_RULES.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11C

- Source · [`src/features/branches/Branches.tsx`](../../src/features/branches/Branches.tsx), [`src/features/dashboard/Dashboard.tsx`](../../src/features/dashboard/Dashboard.tsx), [`src/features/inventory/Inventory.tsx`](../../src/features/inventory/Inventory.tsx), [`src/features/inventory/valuation.ts`](../../src/features/inventory/valuation.ts) **new**, [`src/features/products/Products.tsx`](../../src/features/products/Products.tsx), [`src/features/reports/Reports.tsx`](../../src/features/reports/Reports.tsx), [`src/mocks/handlers/data.ts`](../../src/mocks/handlers/data.ts)
- Tests · [`tests/valuation.test.ts`](../../tests/valuation.test.ts) **new**
- Documentation · [`docs/INVENTORY_VALUATION.md`](../../docs/INVENTORY_VALUATION.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11D

- Source · [`src/features/pos/Terminal.tsx`](../../src/features/pos/Terminal.tsx), [`src/features/pos/scanner.ts`](../../src/features/pos/scanner.ts) **new**, [`src/features/pos/useCart.ts`](../../src/features/pos/useCart.ts), [`src/features/sales/transactions.ts`](../../src/features/sales/transactions.ts)
- Tests · [`tests/scanner.test.ts`](../../tests/scanner.test.ts) **new**
- Documentation · [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11E

- Source · [`src/hooks/useData.tsx`](../../src/hooks/useData.tsx), [`src/offline/ownership.ts`](../../src/offline/ownership.ts) **new**, [`src/offline/repositories/sales.ts`](../../src/offline/repositories/sales.ts), [`src/offline/sync/Sync.tsx`](../../src/offline/sync/Sync.tsx), [`src/offline/sync/send.ts`](../../src/offline/sync/send.ts), [`src/offline/types.ts`](../../src/offline/types.ts)
- Tests · [`tests/ownership.test.ts`](../../tests/ownership.test.ts) **new**
- Documentation · [`docs/OFFLINE_ARCHITECTURE.md`](../../docs/OFFLINE_ARCHITECTURE.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11F

- Source · [`src/api/interceptors.ts`](../../src/api/interceptors.ts), [`src/mocks/handlers/data.ts`](../../src/mocks/handlers/data.ts), [`src/offline/database.ts`](../../src/offline/database.ts), [`src/offline/repositories/sales.ts`](../../src/offline/repositories/sales.ts), [`src/offline/sync/Sync.tsx`](../../src/offline/sync/Sync.tsx), [`src/offline/sync/dispatch.ts`](../../src/offline/sync/dispatch.ts) **new**, [`src/offline/sync/send.ts`](../../src/offline/sync/send.ts), [`src/offline/types.ts`](../../src/offline/types.ts)
- Tests · [`tests/sync.test.ts`](../../tests/sync.test.ts) **new**
- Documentation · [`docs/OFFLINE_ARCHITECTURE.md`](../../docs/OFFLINE_ARCHITECTURE.md), [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11G

- Source · [`src/app/App.tsx`](../../src/app/App.tsx), [`src/features/settings/Settings.tsx`](../../src/features/settings/Settings.tsx), [`src/hooks/useData.tsx`](../../src/hooks/useData.tsx), [`src/layouts/DashboardLayout.tsx`](../../src/layouts/DashboardLayout.tsx), [`src/main.tsx`](../../src/main.tsx), [`src/offline/RecoveryPanel.tsx`](../../src/offline/RecoveryPanel.tsx) **new**, [`src/offline/identity.ts`](../../src/offline/identity.ts), [`src/offline/privacy.ts`](../../src/offline/privacy.ts) **new**, [`src/offline/recovery.ts`](../../src/offline/recovery.ts) **new**, [`src/offline/repositories/sales.ts`](../../src/offline/repositories/sales.ts), [`src/offline/sync/Sync.tsx`](../../src/offline/sync/Sync.tsx)
- Tests · [`tests/recovery.test.ts`](../../tests/recovery.test.ts) **new**, [`tests/sync.test.ts`](../../tests/sync.test.ts)
- Documentation · [`docs/DATA_RECOVERY.md`](../../docs/DATA_RECOVERY.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11H

- Source · [`src/features/accounting/Accounting.tsx`](../../src/features/accounting/Accounting.tsx), [`src/features/accounting/ledger.ts`](../../src/features/accounting/ledger.ts), [`src/features/attendance/Attendance.tsx`](../../src/features/attendance/Attendance.tsx), [`src/features/attendance/device.ts`](../../src/features/attendance/device.ts) **new**, [`src/features/billing/Billing.tsx`](../../src/features/billing/Billing.tsx), [`src/features/billing/ReturnAction.tsx`](../../src/features/billing/ReturnAction.tsx) **new**, [`src/features/dashboard/Dashboard.tsx`](../../src/features/dashboard/Dashboard.tsx), [`src/features/employees/Employees.tsx`](../../src/features/employees/Employees.tsx), [`src/features/payments/Ledger.tsx`](../../src/features/payments/Ledger.tsx), [`src/features/payments/cash.ts`](../../src/features/payments/cash.ts), [`src/features/reports/Reports.tsx`](../../src/features/reports/Reports.tsx), [`src/features/sales/transactions.ts`](../../src/features/sales/transactions.ts), [`src/features/settings/AuditLog.tsx`](../../src/features/settings/AuditLog.tsx) **new**, [`src/features/settings/Settings.tsx`](../../src/features/settings/Settings.tsx), [`src/features/settings/alerts.ts`](../../src/features/settings/alerts.ts) **new**, [`src/features/taxation/calculation.ts`](../../src/features/taxation/calculation.ts), [`src/layouts/DashboardLayout.tsx`](../../src/layouts/DashboardLayout.tsx), [`src/mocks/fixtures/workspace.ts`](../../src/mocks/fixtures/workspace.ts), [`src/mocks/handlers/data.ts`](../../src/mocks/handlers/data.ts)
- Tests · [`tests/modules.test.ts`](../../tests/modules.test.ts) **new**
- Documentation · [`docs/FINANCIAL_RULES.md`](../../docs/FINANCIAL_RULES.md), [`docs/PERMISSION_MATRIX.md`](../../docs/PERMISSION_MATRIX.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11I

- Source · [`src/app/App.tsx`](../../src/app/App.tsx), [`src/components/charts/Trends.tsx`](../../src/components/charts/Trends.tsx), [`src/components/shared/Common.tsx`](../../src/components/shared/Common.tsx), [`src/components/tables/Table.tsx`](../../src/components/tables/Table.tsx), [`src/components/ui/dialog.tsx`](../../src/components/ui/dialog.tsx), [`src/features/pos/Basket.tsx`](../../src/features/pos/Basket.tsx), [`src/features/pos/Terminal.tsx`](../../src/features/pos/Terminal.tsx), [`src/features/pos/pos.css`](../../src/features/pos/pos.css), [`src/features/sales/transactions.ts`](../../src/features/sales/transactions.ts), [`src/features/settings/Settings.tsx`](../../src/features/settings/Settings.tsx), [`src/hooks/useData.tsx`](../../src/hooks/useData.tsx), [`src/layouts/DashboardLayout.tsx`](../../src/layouts/DashboardLayout.tsx), [`src/styles/base.css`](../../src/styles/base.css), [`src/styles/data.css`](../../src/styles/data.css), [`src/styles/layout.css`](../../src/styles/layout.css)
- Tests · [`tests/layout.e2e.ts`](../../tests/layout.e2e.ts) **new**
- Documentation · [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)
- Captures · 15 images in [screenshots](screenshots/).

### 11J

- Source · [`src/api/contracts.ts`](../../src/api/contracts.ts) **new**, [`src/api/interceptors.ts`](../../src/api/interceptors.ts), [`src/app/App.tsx`](../../src/app/App.tsx), [`src/config/index.ts`](../../src/config/index.ts), [`src/features/auth/Auth.tsx`](../../src/features/auth/Auth.tsx), [`src/features/payments/cash.ts`](../../src/features/payments/cash.ts), [`src/hooks/useData.tsx`](../../src/hooks/useData.tsx), [`src/offline/sync/Sync.tsx`](../../src/offline/sync/Sync.tsx), [`src/offline/sync/send.ts`](../../src/offline/sync/send.ts)
- Tests · [`tests/contracts.test.ts`](../../tests/contracts.test.ts) **new**
- Documentation · [`docs/API_CONTRACTS.md`](../../docs/API_CONTRACTS.md), [`docs/phase-11/BACKEND_INTEGRATION_READINESS.md`](../../docs/phase-11/BACKEND_INTEGRATION_READINESS.md) **new**, [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md)

### 11K

- Source · [`src/features/billing/snapshot.ts`](../../src/features/billing/snapshot.ts), [`src/features/pos/Terminal.tsx`](../../src/features/pos/Terminal.tsx), [`src/layouts/DashboardLayout.tsx`](../../src/layouts/DashboardLayout.tsx), [`src/offline/RecoveryPanel.tsx`](../../src/offline/RecoveryPanel.tsx), [`src/offline/recovery.ts`](../../src/offline/recovery.ts), [`src/offline/sync/Sync.tsx`](../../src/offline/sync/Sync.tsx), [`src/offline/sync/dispatch.ts`](../../src/offline/sync/dispatch.ts)
- Tests · [`tests/contracts.test.ts`](../../tests/contracts.test.ts), [`tests/phase11.e2e.ts`](../../tests/phase11.e2e.ts) **new**, [`tests/recovery.test.ts`](../../tests/recovery.test.ts), [`tests/sync.test.ts`](../../tests/sync.test.ts)
- Documentation · [`README.md`](../../README.md), [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md), [`docs/DATA_RECOVERY.md`](../../docs/DATA_RECOVERY.md), [`docs/IMPLEMENTATION_PROGRESS.md`](../../docs/IMPLEMENTATION_PROGRESS.md), [`docs/phase-11/CHANGE_REPORT.md`](../../docs/phase-11/CHANGE_REPORT.md), [`docs/phase-11/REGRESSION_TEST_REPORT.md`](../../docs/phase-11/REGRESSION_TEST_REPORT.md) **new**, [`docs/phase-11/REMAINING_LIMITATIONS.md`](../../docs/phase-11/REMAINING_LIMITATIONS.md) **new**

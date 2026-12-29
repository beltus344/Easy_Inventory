# Easy Inventory · Phase 12 frontend acceptance

**Conditionally accepted for backend integration** · 29 December 2026

The retail frontend is ready for contract review and planned integration under a separate authorization. Local acceptance covers a standalone self-hosted installation using synthetic records, MSW, simulated tenders and temporary browser profiles. It does not grant production approval. No backend, database design implementation, deployment, commit or push was performed.

## Baseline and verified outcome

|Gate|Approved baseline|Phase 12|
|---|---|---|
|Git|Clean main at `5bf1c51`, 195 tracked paths|Local `feature/phase-12-frontend-acceptance` based at the same commit. main unchanged. Working changes intentionally unstaged.|
|Tests|63 unit/component + 18 browser = 81|90 unit/component + 30 browser = **120 passing**. All 22 pre-existing test files unchanged.|
|Build tools|System Node 26.0.0 with npm 12.2.2|26.15.1 LTS pinned and tested with its bundled npm 11.21.3. System toolchain untouched.|
|Production build|Passing, 41 precache entries|Passing, 44 entries and 1,446.40 KiB. Isolated clean build byte-identical.|
|IndexedDB|EasyInventoryDB v2, 15 stores|No schema, version or migration change. Existing v1 upgrade and v2 reopen tests passed. New product, transaction and setup metadata uses existing records.|
|Installed application packages|Locked graph|No additions or resolution changes. Only root engine metadata in the frontend package and lockfile changed. Optional contract tools ran outside the project.|
|Environment|Public frontend defaults|14 documented names in each mode. No new Vite configuration or credential needed.|

See [exact checks and warnings](FINAL_TEST_REPORT.md), [plan](PLAN.md) and [approved brief](../../../docs/architecture/PHASE_12_MASTER_PROMPT.md). The prior [repository verification](../../../docs/backend-handoff/FRONTEND_ACCEPTANCE.md) is historical.

## Defects found and addressed

|Finding|Change and proof|
|---|---|
|A half-paise discount rounded down due to binary floating point. Negative rates could be masked by positive rates.|Compute additive rates in hundredths of a percent with integer intermediates. ₹50 at 0.57% gives ₹0.29. Reject invalid rates, unsafe aggregates, duplicate cart lines and unknown tender strings. [Regression cases](../../tests/retail.test.ts).|
|A sale reversal omitted discount and pricing mode. Returning supplier goods could leave the original payable and excess credit open.|Retain original pricing context, offset the payable and expose only paid credit. Full returns remain the supported allocation. Tests cover signed tax, split cash and collection.|
|Receiving was all-or-nothing. Stock and invoice state were hard to reconcile on partial deliveries.|Add approval and bounded partial receipts with invoice links, batch and expiry facts and discount/tax preview. Reject stale or excessive deliveries. The original combined path remains.|
|The original CSV importer split on commas and had no full preview. Spreadsheet formula prefixes could follow whitespace.|Validate template, quoted cells, duplicates, stock and prices. Stage the complete batch. Harden shared exports and add partner statements. [Catalog tests](../../tests/catalog.test.ts).|
|Repeated SKU and payment scans scaled poorly. Unbounded POS tiles compounded rendering cost.|Use keyed aggregates, memoized scoped stock and an initial 48-tile view with more available. Verify totals and exact scans. [Performance evidence](PERFORMANCE_REPORT.md).|
|Unfinished held or queued work could leave the PWA update prompt available. New remote prices had no explicit review check.|Defer prompt, preserve ownership and queue on uncertain outcomes, detect changed prices in simulated sync and retain exact replay. [Stress scenarios](OFFLINE_STRESS_TEST_REPORT.md).|
|Generic rows lacked domain checks. Direct mock stock-only changes were possible for some non-inventory roles.|Validate critical fields and duplicate IDs before publishing data, reject malformed mock changes, stage batch mutations and deny standalone adjustments. [Role checks](../../tests/permissions.test.ts).|
|An initial setup test showed no branch name in the warehouse list. Build CSS varied when unrelated text files were present.|Show the parent branch and limit Tailwind detection to application source. The setup case and clean build comparison passed.|

## Delivered scope and evidence

- Added private mock setup with a completion guard and proposed owner details. Added SKU aliases, MRP, reorder level, a serial field, price history, pack and gram input, Code 39 label sheets, line discounts, purchase print details and a draft dispatch view. [Functional review and 22 screenshots](FEATURE_GAP_REPORT.md).
- Exercise of all eight default roles, actual direct URL checks, six-width major route review, synthetic print stress, offline fault injection and cache inspection is documented. [Security findings](SECURITY_REVIEW.md) include site and field visibility limitations. No real private credential was identified by the scoped review.
- On the isolated 10,000-product and 50,000-sale dataset, dashboard injection to visible receipt took 142.3 ms on the second run, exact barcode submission to visible cart 100.0 ms and the final JS heap sample 127 MiB. These are local development measurements.
- The [traceability matrix](REQUIREMENT_TRACEABILITY_MATRIX.md) maps the original requirements to code, tests, gaps and acceptance criteria. [Industry scope](INDUSTRY_FEATURE_MATRIX.md) prioritizes retail and supermarkets. Large imports, advanced lots and serial custody, multi-line receiving and vertical-specific operations remain open.
- The [integration package](../../../docs/backend-handoff/README.md) provides typed domain and route inventories, entity relationships, access rules, lifecycle and sync guarantees, incremental API transition and the [validated OpenAPI proposal](../../../docs/backend-handoff/API_SPECIFICATION.yaml). Existing clients continue using v1. The proposed v2 paths are unimplemented.

## Conditions

Before authorizing live use, require real identity and branch/warehouse isolation, authoritative atomic posting and idempotent replay, approved accounting and GST rules, payment verification, protected backups, independent device tests, multi-terminal interruption tests and deployment acceptance. Review [remaining limitations](REMAINING_LIMITATIONS.md) and the [approval register](../../../docs/backend-handoff/TRANSACTION_RULES.md). The handoff is for review only. Phase 13 and database/backend work remain stopped.

## File inventory

### Modified files (44)

|Directory|Files|
|---|---|
|Root|`README.md`|
|docs|`README.md`|
|docs/api|`README.md`|
|docs/architecture|`DEPLOYMENT.md`, `README.md`|
|docs/backend-handoff|`README.md`|
|frontend|`README.md`, `package-lock.json`, `package.json`|
|frontend/docs|`API_CONTRACTS.md`, `DEPLOYMENT.md`, `FINANCIAL_RULES.md`, `IMPLEMENTATION_PROGRESS.md`|
|frontend/scripts|`check-dist.mjs`|
|frontend/src/api|`contracts.ts`|
|frontend/src/app|`PWA.tsx`|
|frontend/src/components/charts|`Trends.tsx`|
|frontend/src/components/tables|`Table.tsx`|
|frontend/src/features/accounting|`Accounting.tsx`|
|frontend/src/features/billing|`Billing.tsx`, `Preview.tsx`, `print.css`|
|frontend/src/features/branches|`Branches.tsx`|
|frontend/src/features/customers|`Partners.tsx`|
|frontend/src/features/dashboard|`Dashboard.tsx`|
|frontend/src/features/inventory|`Inventory.tsx`, `valuation.ts`|
|frontend/src/features/payments|`Ledger.tsx`|
|frontend/src/features/pos|`Basket.tsx`, `Terminal.tsx`, `scanner.ts`|
|frontend/src/features/products|`Products.tsx`|
|frontend/src/features/purchases|`Purchases.tsx`, `logic.ts`|
|frontend/src/features/reports|`Reports.tsx`|
|frontend/src/features/sales|`transactions.ts`|
|frontend/src/features/settings|`Settings.tsx`|
|frontend/src/features/taxation|`calculation.ts`|
|frontend/src/layouts|`DashboardLayout.tsx`|
|frontend/src/mocks/handlers|`data.ts`|
|frontend/src/offline|`recovery.ts`|
|frontend/src/styles|`base.css`|
|frontend/src/types|`domain.ts`|
|frontend/src/utils|`files.ts`|

### Added files (60)

|Directory|Files|
|---|---|
|Root|`.nvmrc`|
|docs/architecture|`PHASE_12_MASTER_PROMPT.md`|
|docs/backend-handoff|`API_SPECIFICATION.yaml`, `DATABASE_REQUIREMENTS.md`, `DOMAIN_MODELS.md`, `INTEGRATION_PLAN.md`, `OFFLINE_SYNC_PROTOCOL.md`, `PERMISSION_MATRIX.md`, `TRANSACTION_RULES.md`|
|frontend/docs/phase-12|`FEATURE_GAP_REPORT.md`, `FINAL_TEST_REPORT.md`, `FRONTEND_ACCEPTANCE_REPORT.md`, `INDUSTRY_FEATURE_MATRIX.md`, `OFFLINE_STRESS_TEST_REPORT.md`, `PERFORMANCE_REPORT.md`, `PLAN.md`, `REMAINING_LIMITATIONS.md`, `REQUIREMENT_TRACEABILITY_MATRIX.md`, `SECURITY_REVIEW.md`|
|frontend/docs/phase-12/screenshots|22 PNG files listed in the [screenshot index](FEATURE_GAP_REPORT.md#screenshot-index)|
|frontend/scripts|`benchmark.mjs`, `check-contract.mjs`|
|frontend/src/features/products|`Import.tsx`, `Labels.tsx`, `catalog.ts`, `code39.ts`, `importCsv.ts`, `labels.css`|
|frontend/src/features/purchases|`Receive.tsx`|
|frontend/src/features/settings|`Setup.tsx`|
|frontend/src/features/taxation|`precision.ts`|
|frontend/src/mocks/handlers|`checkout.ts`|
|frontend/src/offline|`update.ts`|
|frontend/src/types|`models.ts`|
|frontend/tests|`acceptance.e2e.ts`, `catalog.test.ts`, `permissions.test.ts`, `retail.test.ts`, `stress.test.ts`|

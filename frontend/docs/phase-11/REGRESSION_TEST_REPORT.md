# Phase 11 regression test report

29 December 2026 · isolated mock workspaces and Chrome profiles · single Playwright worker

## Results by stage

At each stage `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` and `npm run e2e` ran in `frontend/`. All lint, strict TypeScript and production checks in this table exited successfully. A through J ran the full available Vitest suite and selected browser workflows using Playwright `--grep`. K ran every browser test without a filter. Counts below are cumulative suite results for each checkpoint. They should not be added together.

|Stage|Vitest passed|Vite production transform|Chrome passed|Browser coverage|
|---|---:|---:|---:|---|
|A|33|2.82 s|3|Shift, split, invoice, full return and supplier settlement|
|B|34|2.78 s|2|Receipt sizes and invoice lifecycle|
|C|36|2.80 s|2|Product create/edit and purchase receipt|
|D|43|2.83 s|2|Scanner, split checkout and offline sale|
|E|45|2.75 s|2|Role navigation and offline sale|
|F|49|2.76 s|2|Offline acknowledgment and invoice return|
|G|52|2.93 s|3|Access, reconnect and permission changes|
|H|57|2.78 s|4|Self-service, role changes, hardware simulation, reversal and supplier settlement|
|I|57|2.90 s|2|Mobile routing, focus, screenshots and six register sizes|
|J|59|2.83 s|4|Session access, production worker, offline sale and password recovery|
|K|63|3.02 s|18|All original and added scenarios|

**Final verification.** All 63 tests in 19 Vitest files passed in 7.29 seconds. Chrome passed 18 of 18 in 1.9 minutes. The original 27 unit/component and 11 browser tests remain unchanged. New coverage adds 36 Vitest tests and 7 Playwright tests. Baseline file comparisons are recorded in the [change report](CHANGE_REPORT.md).

Vite 7.3.8 transformed 2,959 modules. The post-build scan of production JavaScript for development identities and mock login markers passed. The PWA generated `sw.js` and Workbox with 41 precache entries totaling 1,426.95 KiB. No deployment took place. No new dependency was installed.

## Reproduced audit defects

|ID|Observed before|Verified after|
|---|---|---|
|C1|Collecting ₹695 after UPI and card sales left expected cash at the ₹100 opening.|Chrome repeated all three sales. Only the cash collection increased expected cash to ₹795. Counted ₹794.50, and the Cashiers report showed a ₹0.50 shortage. Unit checks include balanced, excess, deposit, withdrawal, signed corrections, refund, split, duplicate and cross-shift isolation.|
|H1|Renaming the business changed an issued receipt.|The reprint still showed Green Mart and ₹695 balance at issue after payment and a business rename. A unit check also edits current customer, site, product, tax mode and price. The original issue details persist.|
|H2|Archiving 69 remaining units removed ₹33,568.50 from Inventory.|Chrome sold three units, saw ₹2,39,215.20, attempted archival, saw the stock warning and confirmed the same value afterward. The 21-unit site row in Reports was ₹10,216.50. The legacy archive unit test retains the full ₹33,568.50 across three sites and reconciles transfers, returns and adjustments.|
|H3|A different operator saw zero pending and could not open a shift.|The first owner sold offline, reloaded with manual sync, then signed out. The second cashier opened a shift with zero personal and one other pending sale. Its reference stayed private and retry was disabled. The owner returned, reimported the same file with zero additions, then received a mock acknowledgment.|
|H4|Enter on `8901234567` added the first match.|Chrome showed a no-exact-match message and an empty cart. Two exact scans produced ₹1,390. Duplicate, leading-zero, variant, unknown and archived cases pass in Vitest.|
|C2 open|Production lacks an authoritative service.|The production login shell has no demo selector. Production authentication, authorization, payment finality and financial authority still require integration.|

The original [audit](../audit/PROJECT_STATUS_REPORT.md) contains the initial measurements. Browser tests are in [phase11.e2e.ts](../../tests/phase11.e2e.ts), [layout.e2e.ts](../../tests/layout.e2e.ts) and the unchanged [app.e2e.ts](../../tests/app.e2e.ts).

## Coverage map

|Requested scenarios|Evidence|
|---|---|
|1–5 · Cash, immutable receipts, archival, operator isolation and scanning|C1 and H1–H4 above. `cash`, `snapshot`, `valuation`, `ownership` and `scanner` unit suites.|
|6–7 · Duplicate sync and two tabs|Two tabs saw one pending UUID offline, reconnected, sent exactly one POST and both returned to zero. `sync.test.ts` also races claims, rejects omitted original tenders and accepts unrelated later collections.|
|8–10 · Refresh, interrupted dispatch and logout|Browser offline sale/reconnect and manual-mode handoff. In fake IndexedDB, reopen an interrupted lease, expire and reclaim it, then reject completion by the stale owner. Conflict, authentication failure, bad acknowledgment and atomic rollback are covered.|
|11 · Migration|`sync.test.ts` opens a representative populated v1 database with queue, sale, customer and cart records, upgrades it to v2 and verifies identity, retry fields and retained records. Store retention is also checked against the schema declarations. No user database was reset.|
|12 · Recovery|`recovery.test.ts` covers same-profile recovery, duplicate and acknowledged records, invalid identities, totals, scope, logo sources, frozen discounts and stock projection. Chrome exercises a download, validation and duplicate import. Storage-full messaging has a synthetic test.|
|13–14 · Site and mobile checkout|360 px browser checkout reduces the selected warehouse from 24 to 23 and keeps the branch at 24. Site changes switch shift state. The layout suite checks checkout visibility and cart controls across the tested widths.|
|15 · Dark theme|Computed tick fill matches `#a6b5c7`. Relative luminance contrast on `#192531` is approximately 7.45 to 1, previously 2.71 to 1. This is a sampled control.|
|16–18 · Access, production restrictions and worker compatibility|Original role denial, password and offline production shell tests, configuration tests and mock response validation. Browser checks MSW on development port 5184, PWA on preview port 4184, absence of the demo picker and absence of /api/ entries in preview Cache Storage.|

## Test notes and limits

An initial cash test exposed duplicate validation order. An early screenshot showed compressed category labels and the dark chart initially kept its library default. The final layout check asserts label fit, computed color, checkout position, keyboard focus and visible mobile actions. Two new tests initially selected dropdowns by exact wrapper text. They now use accessible combobox names. A first full run had one layout timeout on Products. Its trace showed a 42-second wait for a 10-second selector and the heading in the failure snapshot. The same check passed on a targeted rerun and in the final suite with its original timeout.

Rollup removed two unrecognized Zod PURE annotations. Node warned about missing experimental localStorage backing during tests. Playwright reported FORCE_COLOR overriding NO_COLOR. No suite was skipped for these warnings.

The suites use mock responses and fake IndexedDB for selected failure cases. Lease expiry simulates a crash. Physical power loss, actual quota exhaustion, other browsers, physical printers/scanners, backend failover and financial approval were not tested. [Remaining limitations](REMAINING_LIMITATIONS.md) apply.

To reproduce, run the five commands above in order. For screenshot refresh, use `PHASE_SCREENSHOTS=1 npm run e2e` for the browser step. Build before preview and use separate development and production origins.

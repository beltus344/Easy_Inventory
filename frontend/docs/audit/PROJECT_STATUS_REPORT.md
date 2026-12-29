# Easy Inventory | Project status and release decision

**29 December 2026 · Frontend 1.0.0 · Architect handoff**

**Recommendation — proceed with integration planning and corrective work. Keep real sales and financial records out of this build.** The application supports substantial end-to-end demonstrations in a single browser. Production routes require a server that is absent here. The most important new evidence concerns cash reconciliation, immutable documents, stock valuation, and recovery of another operator’s pending sale.

## How to use this audit

- [Module status](MODULE_STATUS.md) covers 24 modules, their routes, data, validation and remaining work.
- [Technical audit](TECHNICAL_AUDIT.md) contains the repository tree, installed versions, source findings, IndexedDB, worker, environment and deployment checks.
- [Interface review](UI_UX_AUDIT.md) links all eleven [screenshots](screenshots/), including dark, phone, tablet and form states.
- [API readiness](API_READINESS.md) documents actual wire behavior, access gaps and the proposed Django boundary.
- [Next development plan](NEXT_DEVELOPMENT_PLAN.md) orders ten work packages by risk and dependencies with effort estimates and acceptance checks.

All source paths are relative to `frontend/`. **Observed** means exercised locally in an isolated browser profile. **Tested** means an existing automated assertion passed. **Source** means the behavior or risk was inferred from implementation. **Proposed** means future work. A screenshot proves only the displayed state. Financial figures below are synthetic INR, with no external processing or verification.

## Progress against the ten-phase plan

The existing `docs/IMPLEMENTATION_PROGRESS.md` checks off all ten phases. Treat that as historical delivery of the first frontend pass. The present phase is **post-prototype verification, before Django integration**. There are 19 guarded module routes including profile and employee self-service, with 18 reachable by Super Admin. Seven roles share a capability-filtered dashboard and Employee uses a separate workday view.

The operational inventory is **16 Functional Mock, 8 Partial, 0 Not Started, 0 Backend Integrated**. These are equally counted areas, including overlapping billing concerns. They do not imply a percentage of production effort or legal readiness. Every area has some implementation. No route has demonstrated a live Django contract.

|Phase|Audit disposition|Evidence and open work|
|---|---|---|
|1. Foundation|Complete for frontend scope|Strict TS, locked dependencies, validated public configuration, brand and UI primitives. Plan maintenance for deprecated dependencies.|
|2. Identity and access|Functional mock, partial enforcement|All eight identities tested. Scope and privileged employee edits need server authorization.|
|3. Dashboard and shared controls|Functional mock, partial polish|Charts, dates, filters and lists consume workspace data. KPI scope, accessibility and scale need work.|
|4. Catalog and stock|Partial|Product persistence and paired transfers work. An archive can hide valued stock. Lots and variants are SKU attributes.|
|5. Trading partners and purchasing|Partial|Partner records, one-product orders, full receiving, payment and reversal logic. Missing multi-line, partial receipt and consistent fixture tax.|
|6. Register and documents|Partial|Checkout, holds, split payments, receipts, preview and full return work. Reconciliation and historical reprints have verified defects.|
|7. Offline and PWA|Partial|Atomic sale and queue, retry, refresh and production shell observed. Cross-operator recovery, persistent conflict workflow and multi-tab safety remain.|
|8. Finance, staff and attendance|Partial|Mock ledger, employee profiles and manual or simulated attendance. Financial authority, payroll-grade schedules and device integration absent.|
|9. Analytics, settings and devices|Partial|Report families, CSV, business settings, local export and simulators exist. Audit integrity, alert lifecycle and restore absent.|
|10. Build and verification|Complete for local baseline|All supplied checks pass. Remote environment, physical devices, independent accounting validation, accessibility conformance and load tests remain unverified.|

No numbered phase is wholly untouched. Pending release work crosses phases 2–10 and requires a separately authorized backend effort. The fixed demo identities, illustrative ledger, short provisional invoice references and device test outputs must remain visibly scoped to evaluation. User administration delegates to employee profiles. Backup is a file download. The bridge URL is display-only. These distinctions matter when demonstrating the system.

## Actual verification

Local macOS workspace, Node 26.0.0, npm 12.2.2, Chrome 159.0.8154.113 via Playwright. Development ran on loopback port 5184 and the production preview on 4184. This snapshot contains no Git metadata, so no commit ID or history can be certified. The audit compared SHA-256 checksums of all 115 pre-existing project files outside dependency, generated output and audit directories. Verification regenerated build/test output. All 115 checksums matched after verification. No application code, tests, dependencies, package settings or pre-existing documentation changed.

|Command|Fresh result|
|---|---|
|`npm ls --depth=0` and `npm ls --all --json`|Passed. 43 direct packages. Full tree returned exit 0.|
|`npm run lint`|Exit 0, no ESLint diagnostics. Scope is src, tests and top-level TS files.|
|`npm run typecheck`|Exit 0, no TypeScript errors.|
|`npm run test`|Exit 0. 10 files, 27 tests passed in 3.65 seconds.|
|`npm run build`|Exit 0. Vite 7.3.8 transformed 2,944 modules in 2.82 seconds. Leak check passed. Generated `dist/index.html`, assets, manifest, `sw.js` and `workbox-2fbc6a65.js`. Workbox reported 41 entries, 1,381.01 KiB.|
|`npm run e2e`|Exit 0. 11 passed, 0 failed in 59.1 seconds on one Chrome worker.|

Rollup removed two unrecognized PURE annotations in Zod’s `v4/core/regexes.js` and `v4/core/util.js`. Playwright’s Node worker warned that FORCE_COLOR took precedence over NO_COLOR. No supplied command was missing. Neither warning failed a check. No package installation, upgrade or live deployment took place.

The browser suite asserts protected navigation, persistent product editing, opening a shift and split checkout, four preview sizes, production shell recovery, offline sync, 375px routing and dark theme, employee check-in, permissions with simulated scale, invoice hold and return, purchase receipt and payment, and password recovery. It does not assert the financial invariants below. Additional browser checks created and edited only disposable demo records in isolated profiles. One report-selector probe initially timed out on an exact label lookup. It passed when targeted at the rendered select. Chrome first reported incognito install restrictions. A separate clean persistent test profile reported no installability errors.

## Transaction evidence

A fresh Super Admin workspace showed 15 SKUs, two branches and one warehouse. A shift opened with ₹100 at Indiranagar. Text search matched Basmati Rice 5 kg. F2 and the full barcode `8901234567100` added the correct SKU. A held cart survived navigation and a resumed two-unit cart survived reload. A 5% manual discount plus the 10% SAVE10 coupon deducted ₹208.50 from ₹1,390.00. F4 and simulated cash checkout while offline produced **INV-6E0C4E02**, a sales receipt for **₹1,181.50**, with taxable value ₹1,125.24 and CGST and SGST of ₹28.13 each.

|Observed measure|Before|Disconnected after checkout|After reconnect and refresh|After full return|
|---|---:|---:|---:|---:|
|Originating branch SKU balance in terminal cache|24|22|22|24|
|Same balance in mock service|24|24|22|24|
|Mock service sales documents|180|180|181|182|
|Mock service payment rows including purchases|230|230|231|232|
|Mock service stock movements|0|0|1|2|
|Pending queue rows|0|1|0|0|
|Dashboard today|₹6,015.00|Not sampled|₹7,196.50|₹6,015.00|
|Dashboard available units|1,521|Not sampled|1,519|1,521|

The queue contained one local sale and associated cash payment before acknowledgment. Sales history and Billing displayed the **same document ID**, GST ₹56.26 and zero balance. There was no second invoice row. Products showed aggregate units fall from 72 to 70. Inventory showed 22 at Indiranagar. Estimated profit increased from ₹17,471.17 to ₹17,623.41 and returned to its prior value after reversal. The shift correctly expected ₹1,281.50 for this direct cash sale. Reversal after closing created a second mock document and payment but the local sale archive still contained only the original. That archive alone cannot restore the workspace.

## Highest-risk findings

|ID and impact|Evidence|Required decision|
|---|---|---|
|C1 · Critical for live cash|A separate ₹100 opening shift took ₹695 simulated UPI, ₹695 card and ₹695 on account. Collecting the account in cash on the same site/operator marked it settled, yet the register expected ₹100. The collection omitted operator and shift in `src/features/payments/Ledger.tsx`. `Shift.tsx` sums only matching shift IDs.|Attribute every cash movement to a drawer or explicit non-drawer channel. If collected into this drawer, the expected total is ₹795.|
|C2 · Critical production gate|MSW accepts browser-computed changes. Django session/service handlers are absent. No real provider, immutable posting service or server-enforced access was available.|Keep live operations blocked until authoritative validation, scope, authorization and idempotency are tested. This finding concerns a missing production boundary. No deployed system was tested.|
|H1 · High|Reprinting INV-BDAB9BFD after changing the business name displayed Audit Store in place of Green Mart. `src/features/billing/Preview.tsx` joins current master records.|Freeze seller, customer, tax, address and item details when issuing a document.|
|H2 · High|In the second run archiving a stocked SKU took Inventory from 1,518 to 1,449 units and ₹2,39,215.20 to ₹2,05,646.70. Reports still included the SKU with 21 units at Indiranagar. No movement explained the ₹33,568.50 change.|Define archive and valuation policy. Separate stock ownership from sellability.|
|H3 · High|With one manual pending card sale, the next cashier saw zero pending and could not open a shift. Returning to the originating account and retrying drained the queue.|Provide terminal-wide status without disclosing other operators’ data, and controlled recovery.|
|H4 · High|Entering just `8901234567` matched all 15 products. Enter added the first product. `Terminal.tsx` falls back to `products[0]`.|Require exact scanner matches and explicit selection for ambiguous searches.|

Further risks and proposed work are in the [technical findings](TECHNICAL_AUDIT.md) and [prioritized plan](NEXT_DEVELOPMENT_PLAN.md).

## Reproduction notes for QA

Use a fresh development profile with the supplied demo fixtures for each scenario. Do not clear an active register’s storage. The following are observations from the audit, with source references for investigation.

|ID|Steps and actual result|First code locations to inspect|
|---|---|---|
|C1|Open a ₹100 shift at Indiranagar. Record one ₹695 UPI sale, one card sale of the same amount and a third on account for a customer. Collect the ₹695 balance in cash. Preview Close shift. The paid document shows zero balance while expected cash remains ₹100.|`src/features/payments/Ledger.tsx:43` and `src/features/pos/Shift.tsx:12`|
|H1|Preview the on-account receipt. Rename the business under Settings and reopen the same receipt in history. The heading changes with current settings.|`src/features/billing/Preview.tsx:23–24`|
|H2|After those three one-unit sales, compare Inventory before and after archiving Basmati Rice 5 kg under Products. Open Reports and select Stock valuation. The archived product still has a valued row.|`src/features/inventory/Inventory.tsx:23` and `src/features/reports/Reports.tsx:34`|
|H3|Choose manual sync. Save a card sale with the first operator, refresh, sign out and use the Cashier identity. Open a shift. A sync warning blocks the action with zero visible pending sales. Return to the original identity and retry to confirm recovery.|`src/hooks/useData.tsx:68` and `src/offline/sync/Sync.tsx:18`|
|H4|In POS with All categories selected, enter `8901234567` in search and press Enter. With 15 results, Basmati Rice 5 kg is added without explicit choice.|`src/features/pos/Terminal.tsx:209–213`|

For C2, the production preview returned 404 for a JSON session request without Django. Server-side authority must be demonstrated in a future integrated test environment. The [access assessment](API_READINESS.md) lists source-level concerns separately from these browser reproductions.

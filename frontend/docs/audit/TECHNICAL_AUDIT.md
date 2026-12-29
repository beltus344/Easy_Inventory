# Easy Inventory | Technical audit

**29 December 2026 · Source root `frontend/` · Local verification only**

Read with the [transaction trace and build summary](PROJECT_STATUS_REPORT.md), [access and API review](API_READINESS.md), [module inventory](MODULE_STATUS.md) and [UI evidence](UI_UX_AUDIT.md). Exact package versions and the complete tree appear in the appendices. Observations refer to disposable demo profiles. Risks inferred from source are explicitly distinguished from reproduced failures.

## Architecture

React mounts in `src/main.tsx` after configured IndexedDB and mock initialization. `src/app` supplies providers, BrowserRouter, startup session lookup, lazy page loading, role guards, error recovery and PWA updates. `src/constants` owns default grants. `src/layouts` owns site selection, navigation, account controls and status. Zustand stores current identity and location in memory. TanStack Query holds the authorized workspace. Dexie provides a separate register cache. MSW maintains another database acting as a development service.

|Directory|Responsibility and assessment|
|---|---|
|`public`, `src/config`|Static icons, fallback page, branding, validated browser settings. Root-relative paths assume origin-root hosting.|
|`src/components`, `src/styles`|Radix-based primitives, chart, reusable table, generic editor, directories, typography, colors and responsive CSS. Table owns search, sort, pagination, render and export.|
|`src/features`|Domain views and some pure calculations. Branches also serves Warehouses, Partners serves Customers and Suppliers, Billing serves Sales and Attendance serves My workday. Sharing is intentional.|
|`src/api`, `src/hooks`, `src/stores`|HTTP transport and endpoint strings, query and save functions, session and site state. Most features receive the complete authorized snapshot.|
|`src/types`, `src/utils`|Open row model, resource mapping, selectors, dates, paise formatting and downloads. String dictionaries admit invalid combinations of fields.|
|`src/offline`|Schema, types, catalog projection, atomic sale persistence, user-facing sync and retry loop. Cart storage also lives in a feature hook.|
|`src/mocks`|Service worker setup, local fixture accounts and workspace, auth and transaction handlers. Browser persistence is independent of the terminal database.|
|`src/hardware`|Device descriptors, simulations, barcode helper, browser print adapter. No active bridge transport.|
|`scripts`, `tests`, `docs`|Artifact checks and assets, unit/component/browser verification, current design and operational notes. Prior completion checklists overstate release readiness.|

### Code quality and risks

The source scan counted about 6,601 lines including styles. TypeScript uses strict checking, unused local and parameter checks, ES2022, bundler resolution, no emit and `skipLibCheck`. No explicit `any` in application source, unused import diagnostics or obvious TODO stubs were found. ESLint passes with the supplied configuration. It does not perform a comprehensive type-aware analysis. Unchecked JSON parsing, assertions and open Row values limit the guarantees of a green compiler.

The larger files are `pos/Terminal.tsx` (320 lines), `layouts/DashboardLayout.tsx` (263), `components/tables/Table.tsx` (217), `auth/Auth.tsx` (210), `pos/Basket.tsx` (205) and `inventory/Inventory.tsx` (200). The main issue is the number of responsibilities. The register manages keys, search, cart rules, shifts, storage, checkout and print decisions. The layout handles multiple menus and session actions. Extract transaction orchestration and selectors first. Avoid duplicating the shared directories.

Empty `src/assets`, `src/features/returns`, `src/features/suppliers` and `src/features/warehouses` suggest separate implementations that do not exist. The corresponding behavior lives elsewhere. `public/offline.html` is reachable but disconnected from automatic navigation fallback. The barcode simulation helper is separate from the actual keyboard handler. No redundant application copy was identified. A full dead-code or reachability proof was outside this review.

|Priority|Evidence and impact|Action|
|---|---|---|
|Critical C1|Observed missing ₹695 in expected drawer cash after settlement. `features/payments/Ledger.tsx` omits operator and shift. `features/pos/Shift.tsx` filters on shift ID.|Unify cash events and test expected versus counted cash across sales, collections and returns.|
|Critical C2|Production session API missing in preview. Source shows browser-owned mock identity, sales amounts, tax, stock and role checks. No real authority for cash or inventory.|Block real operations until trusted identity, permissions and atomic postings are verified.|
|High H1|Observed receipt identity change after renaming the business in Settings. `billing/Preview.tsx` resolves live customer, business and branch. Warehouse names also use a branch-only lookup.|Freeze issued document facts. Separate payment history updates from original invoice content.|
|High H2|Observed archived inventory disappear from totals while valuation still included it. Dashboard and Inventory filter inactive products and Reports iterates all products.|Agree on a stock ownership policy independent of sellability. Test all three views together.|
|High H3|Observed zero personal pending count while another operator’s queue blocked shift opening. Item retention after retry was verified.|Expose safe terminal status, scoped handover and conflict recovery.|
|High H4|Observed partial barcode pick the first of 15 matches. `Terminal.tsx` falls back to the first filtered product.|Use exact scan rules and explicit human selection for ambiguity.|
|High|Source shows role assignment beyond normal staff maintenance, excessive workspace fields, broad stock exceptions and retained customer data. See [access review](API_READINESS.md).|Isolate terminal, tenant and user data. Require independent action authorization.|
|High|Source shows no durable cross-tab sync ownership, weak duplicate comparison, local-only failures and no queue restoration. Clearing storage can lose unacknowledged sales.|Add durable recovery, deduplication and multi-tab tests. Preserve pending writes through upgrades.|
|High|Source shows illustrative opening balances, inconsistent seeded purchase tax and hardcoded journal accounts. New data and historical fixtures cannot support a complete financial tie-out.|Build balanced fixtures and reconcile from authoritative postings before financial use.|
|Medium|Snapshot refresh, embedded image data URLs, repeated stock and balance scans, in-memory sorting and full CSV generation scale with the entire workspace. `Reports.tsx` loops through sites × products and scans stock per pair.|Bound queries, index selectors and benchmark realistic catalogs. No large-volume measurement was performed.|
|Medium|Required checks and format patterns coexist with loose relation checks, CSV parsing and minimal response validation. `JSON.parse` of settings, lines and projected data can throw. localStorage theme read precedes startup error handling.|Validate typed boundaries, handle storage rejection and offer recovery without erasing records.|
|Medium|`providers.tsx` catches render errors, while asynchronous updates and storage failures use individual catches. Failed initial session requests all look like logout. Form and focus issues are in the UI report.|Differentiate transient service errors, validation and expiry. Test corrupted data and restricted storage.|
|Medium|Hardware simulation can be explicitly re-enabled by production build settings. Demo payment language and behavior remain even with hardware disabled.|Assert production policy during build and block simulated financial actions before real rollout.|
|Low|Repeated rate and tender arrays, status strings, placeholder directories, dependency warnings and scattered role checks add maintenance cost.|Consolidate policy definitions and review obsolete files and upgrades separately.|

No broken standard route was found in the exercised access matrix. Existing narrow-screen tests traverse all 18 Super Admin destinations. An unauthorized route and the employee home were also exercised. No general dead-button pattern emerged. Important limits are explicit simulations, the Users link leading to staff management, Backup offering only download, and print calling a browser dialog. Neither every button nor every permission combination was exhaustively exercised.

## IndexedDB and offline behavior

### Automatic schema

`src/offline/database.ts` constructs **EasyInventoryDB, version 1**. `src/main.tsx` opens it when offline support is enabled. Dexie creates its schema in the current browser origin without a server, key or connection URL. Every store uses a caller-provided string `id` primary key. Below are **all 15 stores**. A dash means no secondary index. No secondary index is declared unique.

|Store|Secondary indexes|Purpose and writing path|
|---|---|---|
|products|sku, barcode|Catalog copies|
|categories|—|Category copies|
|productVariants|parent|Products with parent or variant fields|
|stockBalances|[location+product]|Site/product quantities. ID also encodes the two IDs joined with a colon|
|customers|—|Contact and pricing records|
|taxRates|—|Distinct rates derived from products|
|priceLists|—|Retail and wholesale price projections|
|carts|—|Live cart and held array by operator, site and register mode|
|sales|operator, location, date|Locally captured sale documents with a location sequence|
|payments|document|Local tender rows linked by document|
|posShifts|operator, location|Copies of workspace shifts|
|syncQueue|operator, status, next, created|Sale, payments, attempts, retry timestamp, error and status|
|syncLogs|operator, date|Acknowledgments and error messages|
|terminalSettings|—|First business settings row serialized with the key business|
|invoiceSequences|—|Increasing value per site|

MSW uses a **different** database, `EasyInventoryMockService` version 1, store `state`, primary key `id`, no secondary indexes. Its single workspace record is the mock service’s authority. Browser clearing affects both. Query data in memory is a third layer and is lost on reload.

### Write and recovery path

1. **Cache.** `src/hooks/useData.tsx` fetches the authenticated snapshot. `src/offline/repositories/sales.ts` is the main local repository. `cacheCatalog` projects pending orders onto it and bulk-upserts catalog, stock, customers, shifts and derived tables in one transaction. Missing records are not pruned. Product rendering consumes the query projection. Stored products alone cannot reconstruct a signed-in workspace.
2. **Cart.** `features/pos/useCart.ts` loads a key formed from user, site and default document kind. Hold moves a whole cart into the held array. Resume preserves an existing live cart when necessary. Changes write asynchronously. A failed write warns by toast and a failed restore offers Retry. There is no shared tab ownership.
3. **Checkout.** With offline support on, even connected POS and invoice submissions first use `persistSale`. It rejects a local duplicate ID, projects queued orders, checks stock and guards against a lower cached balance. A single Dexie transaction covers sale, tender rows, balance changes, sequence, queue insertion and reset of a matching live cart. An aborted transaction should roll back that group. The invoice display uses the configured prefix and the first eight UUID characters, independently of the site counter.
4. **Pending view.** `project` skips already-present IDs, adds pending sale and payment rows and deducts stock for stock-posting documents. Stock movement history is created at service posting. The repository considers all queued items while the view projects the current operator’s items. General edits, shift opening/closing, later collections and returns use `useSave` directly. There is no general offline write queue for those actions.
5. **Replay.** `src/offline/sync/Sync.tsx` listens to online state and operator queue changes. Automatic mode runs on trigger and every 12 seconds while eligible. Manual mode waits for Retry now. `send.ts` sorts by creation time, sends the UUID as both body ID and Idempotency-Key and requires a matching accepted ID plus matching sale in the returned workspace.
6. **Failure.** First retry becomes eligible after four seconds, doubling to 300 seconds. The timer affects actual dispatch time. A 409 stays in conflict until manual retry. Other failures including permanent validation errors can retry repeatedly. Manual retry bypasses timing and conflict skips. The dialog shows attempts, errors and recent entries. No merge, reassignment or safe cancellation flow was found.
7. **Confirmation.** The client caches and applies the returned snapshot, deletes the queue item and then logs the outcome. These are separate operations. The mock avoids reposting the same ID but checks only the amount for content conflicts. Equal-total changes are insufficiently checked. Final server-side idempotency remains a prerequisite.

### Evidence and loss scenarios

- **Observed.** A held cart survived navigation. A resumed cart with quantity two survived reload. Disconnected checkout created one pending item and changed local stock 24 → 22 while the mock service remained at 24. Reconnection produced one sale, one payment and one movement, drained the queue and retained stock at 22 after refresh. Full return restored 24. Sale history and the dashboard reflected the change. See the [before/after trace](PROJECT_STATUS_REPORT.md).
- **Observed separately.** A manually queued card sale remained pending after reload. Switching to Cashier showed zero pending, but the global queue count in `useSave` blocked a new shift. The originating operator retried and cleared the queue. One local sale remained. A later return in the other scenario was absent from the local checkout archive.
- **Tested.** The supplied tests cover cart and sale persistence, duplicate and stock safeguards, rollback, acknowledgment mismatch, failures and conflicts. They do not establish behavior under real server contention, interrupted upgrades, device loss or multi-terminal reconciliation.
- **Limit.** A running authorized register with an open shift supports local checkout. A fresh offline load of production returned to login. `App.tsx` asks for a session and `Workspace` expects an API response. No offline credential or cached permission grant establishes a new session.
- **Source risks.** The in-memory `running` flag coordinates only one JS context. Live tabs can race. A stale cache may survive record deletion or role change. Sync logs reverse the operator index, which does not guarantee chronological order. No explicit tenant namespace, retention or pruning policy, encrypted local vault, quota rescue or recovery of a purged queue was found. The JSON workspace export excludes sync state. Never use clearing browser data as a reconciliation procedure.

## Billing, simulation and finance

These checks complement the [full browser trace](PROJECT_STATUS_REPORT.md). Register files are under `src/features/pos`. Monetary processing is in `src/features/taxation/calculation.ts` and `src/features/sales/transactions.ts`.

|Capability|Actual finding|
|---|---|
|Product discovery|Text, SKU, barcode and category filtering operate on active workspace products. Observed F2 and exact scan. H4 is reproducible by entering `8901234567` and pressing Enter with all products shown. The configured suffix can also be Tab.|
|Cart and price|Quantity updates check stock except for non-stock document types. Customer pricing selects wholesale when available. Override is checked again at finish. Held and resumed carts persisted in the observed flow. No reservation across terminals.|
|Discount and tax|Manual, customer and coupon percentages add, with a combined 0–100 check. Uses integer paise, rounds each line and allocates odd local tax remainders to SGST. Normal invoice forces zero tax. The tested ₹1,390 basket yielded ₹208.50 discount and ₹56.26 inclusive GST. No independent statutory verification.|
|Tender|Observed simulated cash, UPI, card and on-account transactions. Tested split amounts balance. Source supports cash plus card or UPI and later settlement by Cash, UPI, Card or Bank. There is no acquirer, confirmation, bank settlement or external verification.|
|Documents|Quotation and proforma do not post payment or stock. Credit and debit notes require a customer, with credit amount negative. They do not implement a stock return. Retrieved receipt appeared once across Sales and Billing. A full refund restores stock and negates recorded tender.|
|Shifts|Direct cash sale correctly raised expected cash from ₹100 to ₹1,281.50. A separate sale on credit followed by cash settlement left the ₹100 drawer unchanged. The refund row omits a shift and its payment may have an empty shift when no open session exists. Invoice mode can proceed without a register shift.|
|Print|Preview accepts 58 mm, 80 mm, A4 and A5. Browser tests exercised size choices. `src/hardware/printer.ts` sets a temporary page rule and calls window.print. Receipt sizes use CSS width and automatic page size. No device output, cutter or cash drawer was verified.|
|Hardware|Settings returns timestamped labels for six simulations. The barcode sample and 1.25 kg scale result are fixed. A device test alone does not create attendance. Attendance has a separate mapped scan flow. No bridge transport is implemented.|

The development workspace began with 180 sales records, 230 payment rows, 90 purchases and zero stock movements. A seeded purchase total was 4,865 paise lower than applying the new purchase calculation to its quantity, price and tax. This prevents reconstructing a reliable opening position. `src/features/accounting/ledger.ts` generates journal pairs from entries, sales, received purchases and payments. Cash maps to a0 and everything else to a1. New bank accounts do not automatically change routing. Opening inventory and independent stock movements are not fully represented. Dashboard estimated profit uses period sales less tax, cost and expense entries. The ledger also includes recorded income and account classifications. Balanced test journals do not guarantee agreement with stock and drawer activity.

## Public environment configuration

All four files contain the same **14 public keys**. No extra environment files appeared in the inspected project. No private values are reproduced. `README.md` documents the settings. `src/config/env.ts` parses with a strict Zod object at Vite configuration and browser startup, converts literal true/false strings, freezes output and reports invalid keys without values. `vite.config.ts` takes the list of schema keys as public prefixes. Unknown VITE_ keys are rejected by schema validation. All included values must be safe to publish.

|File|App mode|Mock flag|Hardware simulation|Offline|PWA flag|
|---|---|---|---|---|---|
|`.env.example`|development template|On|On|On|On|
|`.env.development`|development|On|On|On|On|
|`.env.test`|test|On|On|On|On|
|`.env.production`|production|Off|Off|On|On|

|Key|Purpose and constraint|
|---|---|
|`VITE_APP_NAME`|Application title, fixed to Easy Inventory|
|`VITE_APP_SHORT_NAME`|Manifest short name, fixed to Easy Inventory|
|`VITE_APP_DESCRIPTION`|Nonempty manifest and HTML description|
|`VITE_APP_VERSION`|Three numeric version components, user-facing release label|
|`VITE_APP_ENV`|development, production, test or staging discriminator|
|`VITE_API_BASE_URL`|Same-origin `/api/v1` by default or public HTTP(S) origin with that path|
|`VITE_ENABLE_MOCK_API`|Requires both Vite development and development app mode to start MSW|
|`VITE_ENABLE_OFFLINE`|Auto-open terminal database and enable cart, catalog and replay behavior|
|`VITE_ENABLE_PWA`|Enable plugin and update UI. Default development still uses the mock worker only|
|`VITE_ENABLE_HARDWARE_SIMULATION`|Enable simulation buttons and mapped attendance test events|
|`VITE_HARDWARE_BRIDGE_URL`|Public HTTP(S) address displayed by a disconnected bridge adapter|
|`VITE_DEFAULT_CURRENCY`|INR formatting|
|`VITE_DEFAULT_LOCALE`|Indian English formatting|
|`VITE_DEFAULT_TIMEZONE`|Asia/Kolkata business dates and times|

The URL validator disallows embedded credentials, queries and fragments. It permits HTTP, so enforce trusted HTTPS destinations for public builds. No paid service, external API key, cloud database or database connection string was needed for development. No hardcoded live API endpoint or private application credential was found. The development fixture password and a build-detection marker are intentional. `scripts/check-dist.mjs` checks emitted asset JS for three known demo identifiers. It passed. This is a narrow regression check, without a general secret scan. The test-mode mock flag by itself does not pass the development app-mode condition. The production hardware default is off, but the hardware flag lacks the independent development-only check used by mock auth. A separate simulation-only payment workflow remains in the application.

## PWA, service workers and deployment

|Check|Observed or source result|
|---|---|
|Manifest and icons|Production generated `manifest.webmanifest` for Easy Inventory with root start URL, standalone display and decoded 192×192 and 512×512 PNG icons. Browser manifest errors list was empty.|
|Installability|A private test context reported the incognito restriction. A clean persistent Chrome profile returned an empty installability error list. This is a browser diagnostic. Actual installation, OS integration and device-specific prompts remain unverified.|
|Development|Observed only `/mockServiceWorker.js` registered at the development origin on port 5184. Vite serves the script through middleware. A development checkout does not test an installed Workbox application.|
|Production preview|Observed `/sw.js` at the origin on 4184 with a Workbox precache containing 39 runtime entries and no API URLs. Build output reported 41 precache entries totaling 1,381.01 KiB. These are distinct build and browser measurements. No demo sign-in controls.|
|Offline fallback|Workbox falls back to `/index.html` except `/api/`. After first load, navigating to `/reports` offline produced the login shell. `/offline.html` loaded directly offline. The static offline page is not the automatic navigation fallback.|
|Updates|`src/app/PWA.tsx` uses prompt registration. The prompt is suppressed on POS, Billing and Sales and when any stored live cart has items. Held carts, unrelated dirty forms and queue state are not separate checks. No rolling-version update was executed.|
|Privacy and coexistence|No personalized API response was found in Cache Storage. Customer data remains in Dexie. No active MSW/Workbox conflict was observed on the two separate origins. Both workers use root scope, so reusing the same origin across modes warrants a stale registration test.|

### Coolify readiness

**Buildable static shell. Operational release blocked.** No Coolify instance, production domain, TLS certificate, reverse proxy or Django upstream was tested or deployed. The local preview served a direct `/settings` navigation as HTML with status 200 and served the worker. An API session GET requesting JSON returned 404. Local SPA routing does not establish proxy behavior on a target server.

- [Existing deployment guide](../DEPLOYMENT.md) specifies project base `/frontend` when the parent directory is the repository root, or `/` when frontend is the root. Node 24 is proposed there. Actual local verification used Node 26.0.0 and npm 12.2.2. The package allows Node ^22.13.0 or ≥24.0.0. Clean installation under the proposed target runtime remains unverified.
- For a future approved release validate `npm ci`, `npm run build`, static output `dist/` and SPA fallback against the [Coolify Nixpacks deployment guide](https://coolify.io/docs/applications/builds/nixpacks/deploy). Rebuild after changing public settings. Keep mocks and hardware simulation disabled.
- Reserve `/api/` for an authenticated upstream ahead of the HTML fallback. The documented Nginx example returns 503 there until configured. Use a trusted same-origin session/CSRF setup or validate credentialed cross-origin policy. Exclude personal API data from public caching.
- Use HTTPS outside local development and verify root scope, worker MIME type, manifest and update behavior. See [MDN worker registration](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register) and [PWA installability](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable). Revalidate HTML and worker files, cache fingerprinted assets and test compatible rollback with pending sales intact.

## Verification and bundle evidence

`npm run lint` and `npm run typecheck` returned 0 without diagnostics. `npm run test` passed 27 tests across 10 files in 3.65 s. `npm run e2e` passed all 11 Playwright cases in 59.1 s on one Chrome worker. The runner warned that FORCE_COLOR superseded NO_COLOR. No failing tests. There is no coverage percentage in these runs. E2E is a separate script outside `npm run check`.

`npm run build` returned 0 using Vite 7.3.8. 2,944 modules transformed in 2.82 s. Two Rollup warnings removed misplaced PURE annotations in Zod `v4/core/regexes.js` at 74 and `v4/core/util.js` at 400. Workbox generated `dist/sw.js` and `dist/workbox-2fbc6a65.js`. The mock marker check passed. The largest feature chunk was Dashboard. Route splitting already separates the register and dashboard. These transfer sizes are build observations, without timing a real device.

|Selected output|kB|gzip kB|
|---|---:|---:|
|index.html|0.96|0.45|
|Main CSS|18.55|5.49|
|Terminal JS|14.05|5.32|
|Controls|71.38|24.91|
|IndexedDB|101.01|33.09|
|Validation|123.76|38.26|
|Entry JS|220.07|72.09|
|React runtime|262.53|83.48|
|Dashboard|477.10|136.32|

## Appendix A · Installed stack

Exact versions below were read from installed manifests and checked against the lockfile. `npm ls --depth=0` and `npm ls --all --json` succeeded. Direct means explicitly declared by this project. A development dependency can participate in browser development or the release build.

- **IndexedDB** is the browser storage API available in the audited Chrome 159.0.8154.113 environment. It has no separate npm version. Dexie is used in the application and fake-indexeddb in isolated tests.
- **shadcn/ui** has a New York style `components.json` with aliases and local Button and Dialog implementations using Radix, CVA and Tailwind utilities. No standalone shadcn package or CLI was installed. Component provenance and a generator version cannot be certified.
- **Dependencies.** No missing direct package, incompatible peer reported by npm, duplicate direct declaration or build-blocking version issue was found. Testing Library DOM and workbox-window are indirect integration requirements. Prettier has configuration but no package script. No clearly removable direct dependency was established.
- **Deprecations.** Lockfile metadata marks ESLint 9.39.5 unsupported and glob 11.1.0 deprecated. The latter is transitive through the PWA/Workbox build chain. Plan compatible upgrades and retest. This inspection did not query a live vulnerability database or certify an absence of vulnerabilities.

|Direct package|Installed|Group|Observed configuration or use|
|---|---|---|---|
|@fontsource-variable/inter|5.3.2|Runtime|Local WOFF2 in base.css|
|@hookform/resolvers|5.9.2|Runtime|Auth form Zod resolver|
|@radix-ui/react-dialog|1.3.8|Runtime|Accessible dialog primitives in ui/dialog|
|@radix-ui/react-slot|1.5.6|Runtime|Button asChild support|
|@tanstack/react-query|5.109.0|Runtime|Query provider and workspace reads in useData|
|axios|1.23.0|Runtime|Credentialed client and interceptors|
|class-variance-authority|0.7.1|Runtime|Button styles and sizes|
|clsx|2.1.1|Runtime|Class assembly in utils/cn|
|date-fns|4.4.0|Runtime|Date ranges, parsing and formatting|
|dexie|4.4.7|Runtime|IndexedDB schemas, reads and transactions|
|dexie-react-hooks|4.4.0|Runtime|Live queries for pending records, updates and sync|
|lucide-react|0.552.0|Runtime|Navigation and action icons|
|react|19.3.1|Runtime|Function components, state, context, suspense and lazy routes|
|react-dom|19.3.1|Runtime|createRoot in main.tsx|
|react-hook-form|7.94.0|Runtime|Auth and generic Editor|
|react-router-dom|7.18.8|Runtime|BrowserRouter, Routes, Guard, links and redirection|
|recharts|3.11.3|Runtime|Area and bar charts in components/charts/Trends|
|sonner|2.0.8|Runtime|Provider Toaster and action feedback|
|tailwind-merge|3.7.3|Runtime|Class resolution in utils/cn|
|zod|4.6.7|Runtime|Configuration and sign-in form schemas|
|zustand|5.1.1|Runtime|Session, online state and site selection|
|@eslint/js|9.39.5|Development|Base ESLint rules|
|@playwright/test|1.66.1|Development|Browser suite in tests/app.e2e.ts and icon tooling|
|@tailwindcss/vite|4.3.5|Development|Tailwind build plugin|
|@testing-library/dom|10.4.2|Development|DOM utilities via React Testing Library, indirect use|
|@testing-library/react|16.3.3|Development|Rendered component tests|
|@types/node|24.19.5|Development|Node tool type declarations|
|@types/react|19.3.4|Development|React and JSX declarations|
|@types/react-dom|19.3.0|Development|DOM rendering declarations|
|@vitejs/plugin-react|5.2.0|Development|React transform in vite.config.ts|
|eslint|9.39.5|Development|Lint script and config|
|eslint-plugin-react-hooks|5.2.0|Development|Hook lint rules|
|fake-indexeddb|6.2.9|Development|In-memory IndexedDB in repository tests|
|jsdom|27.4.0|Development|DOM environment in component tests|
|msw|2.15.0|Development|Development worker, auth and workspace routes|
|prettier|3.10.3|Development|Formatting configuration present, no package command|
|tailwindcss|4.3.5|Development|CSS import and utilities in JSX|
|typescript|5.9.3|Development|Strict checks via tsc --noEmit|
|typescript-eslint|8.79.0|Development|TypeScript lint configuration|
|vite|7.3.8|Development|Development, preview and successful production build|
|vite-plugin-pwa|2.0.0|Development|Generated manifest, Workbox worker and registration hook|
|vitest|4.1.12|Development|10 test files run|
|workbox-window|7.4.1|Development|Indirect registration through virtual PWA client, production chunk present|

### Dependency resolution

The lockfile paths present on disk yielded 684 installed directories, 645 distinct package names and 672 distinct name/version pairs. There were 0 version mismatches at those paths. Excludes the application root, uninstalled platform options and global tools. The following 23 package names have multiple installed versions. These can reflect legitimate transitive constraints. Review the parent dependency chains before deduplicating.

|Name|Installed versions|
|---|---|
|@open-draft/deferred-promise|2.2.0, 3.0.0|
|agent-base|6.0.2, 7.1.4|
|ajv|6.15.1, 8.21.0|
|ansi-styles|4.3.0, 5.2.0|
|balanced-match|1.0.2, 4.0.4|
|brace-expansion|1.1.22, 2.1.8, 5.1.6|
|eslint-visitor-keys|3.4.3, 4.2.1, 5.0.1|
|estree-walker|2.0.2, 3.0.3|
|https-proxy-agent|5.0.2, 7.0.7|
|ignore|5.3.2, 7.0.18|
|json-schema-traverse|0.4.1, 1.0.0|
|lru-cache|11.6.8, 5.1.1|
|magic-string|0.30.21, 1.5.4|
|minimatch|10.2.6, 11.0.30, 3.1.5, 5.1.9|
|pretty-bytes|5.6.0, 6.1.1|
|react-is|17.0.2, 19.3.1|
|reselect|5.2.0, 5.4.0|
|semver|6.3.2, 7.8.6|
|set-cookie-parser|2.7.3, 3.2.3|
|source-map|0.6.1, 0.8.0|
|tslib|2.8.1, 2.9.1|
|type-fest|0.16.0, 5.10.0|
|whatwg-mimetype|4.0.0, 5.0.0|

<details>
<summary>Full installed package inventory including transitive versions</summary>

```text
@acemir/cssom@0.9.33
@apideck/better-ajv-errors@0.3.7
@asamuzakjp/css-color@4.1.2
@asamuzakjp/dom-selector@6.8.1
@asamuzakjp/nwsapi@2.3.9
@babel/code-frame@7.29.20
@babel/compat-data@7.29.17
@babel/core@7.29.21
@babel/generator@7.29.21
@babel/helper-annotate-as-pure@7.29.17
@babel/helper-compilation-targets@7.29.17
@babel/helper-create-class-features-plugin@7.29.20
@babel/helper-create-regexp-features-plugin@7.29.20
@babel/helper-define-polyfill-provider@0.6.8
@babel/helper-globals@7.29.17
@babel/helper-member-expression-to-functions@7.29.18
@babel/helper-module-imports@7.29.17
@babel/helper-module-transforms@7.29.20
@babel/helper-optimise-call-expression@7.29.17
@babel/helper-plugin-utils@7.29.17
@babel/helper-remap-async-to-generator@7.29.17
@babel/helper-replace-supers@7.29.17
@babel/helper-skip-transparent-expression-wrappers@7.29.17
@babel/helper-string-parser@7.29.20
@babel/helper-validator-identifier@7.29.20
@babel/helper-validator-option@7.29.17
@babel/helper-wrap-function@7.29.18
@babel/helpers@7.29.20
@babel/parser@7.29.21
@babel/plugin-bugfix-firefox-class-in-computed-class-key@7.29.17
@babel/plugin-bugfix-safari-class-field-initializer-scope@7.29.17
@babel/plugin-bugfix-safari-id-destructuring-collision-in-function-expression@7.29.17
@babel/plugin-bugfix-safari-rest-destructuring-rhs-array@7.29.17
@babel/plugin-bugfix-v8-spread-parameters-in-optional-chaining@7.29.17
@babel/plugin-bugfix-v8-static-class-fields-redefine-readonly@7.29.17
@babel/plugin-proposal-private-property-in-object@7.21.0-placeholder-for-preset-env.2
@babel/plugin-syntax-import-assertions@7.29.17
@babel/plugin-syntax-import-attributes@7.29.17
@babel/plugin-syntax-unicode-sets-regex@7.18.6
@babel/plugin-transform-arrow-functions@7.29.17
@babel/plugin-transform-async-generator-functions@7.29.18
@babel/plugin-transform-async-to-generator@7.29.17
@babel/plugin-transform-block-scoped-functions@7.29.17
@babel/plugin-transform-block-scoping@7.29.20
@babel/plugin-transform-class-properties@7.29.17
@babel/plugin-transform-class-static-block@7.29.17
@babel/plugin-transform-classes@7.29.20
@babel/plugin-transform-computed-properties@7.29.17
@babel/plugin-transform-destructuring@7.29.17
@babel/plugin-transform-dotall-regex@7.29.17
@babel/plugin-transform-duplicate-keys@7.29.17
@babel/plugin-transform-duplicate-named-capturing-groups-regex@7.29.17
@babel/plugin-transform-dynamic-import@7.29.17
@babel/plugin-transform-explicit-resource-management@7.29.17
@babel/plugin-transform-exponentiation-operator@7.29.17
@babel/plugin-transform-export-namespace-from@7.29.17
@babel/plugin-transform-for-of@7.29.17
@babel/plugin-transform-function-name@7.29.17
@babel/plugin-transform-json-strings@7.29.17
@babel/plugin-transform-literals@7.29.17
@babel/plugin-transform-logical-assignment-operators@7.29.17
@babel/plugin-transform-member-expression-literals@7.29.17
@babel/plugin-transform-modules-amd@7.29.17
@babel/plugin-transform-modules-commonjs@7.29.17
@babel/plugin-transform-modules-systemjs@7.29.18
@babel/plugin-transform-modules-umd@7.29.17
@babel/plugin-transform-named-capturing-groups-regex@7.29.17
@babel/plugin-transform-new-target@7.29.17
@babel/plugin-transform-nullish-coalescing-operator@7.29.17
@babel/plugin-transform-numeric-separator@7.29.17
@babel/plugin-transform-object-rest-spread@7.29.17
@babel/plugin-transform-object-super@7.29.17
@babel/plugin-transform-optional-catch-binding@7.29.17
@babel/plugin-transform-optional-chaining@7.29.17
@babel/plugin-transform-parameters@7.29.20
@babel/plugin-transform-private-methods@7.29.17
@babel/plugin-transform-private-property-in-object@7.29.17
@babel/plugin-transform-property-literals@7.29.17
@babel/plugin-transform-react-jsx-self@7.29.7
@babel/plugin-transform-react-jsx-source@7.29.7
@babel/plugin-transform-regenerator@7.29.20
@babel/plugin-transform-regexp-modifiers@7.29.20
@babel/plugin-transform-reserved-words@7.29.17
@babel/plugin-transform-shorthand-properties@7.29.17
@babel/plugin-transform-spread@7.29.18
@babel/plugin-transform-sticky-regex@7.29.17
@babel/plugin-transform-template-literals@7.29.17
@babel/plugin-transform-typeof-symbol@7.29.17
@babel/plugin-transform-unicode-escapes@7.29.20
@babel/plugin-transform-unicode-property-regex@7.29.17
@babel/plugin-transform-unicode-regex@7.29.17
@babel/plugin-transform-unicode-sets-regex@7.29.17
@babel/preset-env@7.29.20
@babel/preset-modules@0.1.6-no-external-plugins
@babel/runtime@7.29.20
@babel/template@7.29.17
@babel/traverse@7.29.20
@babel/types@7.29.20
@csstools/color-helpers@6.1.3
@csstools/css-calc@3.4.4
@csstools/css-color-parser@4.2.8
@csstools/css-parser-algorithms@4.0.3
@csstools/css-syntax-patches-for-csstree@1.1.17
@csstools/css-tokenizer@4.0.3
@emnapi/core@1.11.3
@emnapi/runtime@1.11.3
@emnapi/wasi-threads@1.2.3
@esbuild/darwin-arm64@0.28.2
@eslint-community/eslint-utils@4.10.1
@eslint-community/regexpp@4.12.4
@eslint/config-array@0.21.2
@eslint/config-helpers@0.4.2
@eslint/core@0.17.0
@eslint/eslintrc@3.3.7
@eslint/js@9.39.5
@eslint/object-schema@2.1.7
@eslint/plugin-kit@0.4.1
@exodus/bytes@1.16.0
@fontsource-variable/inter@5.3.2
@hookform/resolvers@5.9.2
@humanfs/core@0.19.2
@humanfs/node@0.16.8
@humanfs/types@0.15.0
@humanwhocodes/module-importer@1.0.1
@humanwhocodes/retry@0.4.3
@inquirer/ansi@2.1.2
@inquirer/confirm@6.4.2
@inquirer/core@12.1.2
@inquirer/figures@2.1.1
@inquirer/type@4.3.2
@isaacs/cliui@9.0.0
@isaacs/nonrecursive-glob-match@1.1.14
@jridgewell/gen-mapping@0.3.13
@jridgewell/remapping@2.3.5
@jridgewell/resolve-uri@3.1.3
@jridgewell/source-map@0.3.11
@jridgewell/sourcemap-codec@1.6.0
@jridgewell/trace-mapping@0.3.31
@mswjs/interceptors@0.41.9
@napi-rs/wasm-runtime@1.2.2
@open-draft/deferred-promise@2.2.0
@open-draft/deferred-promise@3.0.0
@open-draft/logger@0.3.0
@open-draft/until@2.1.0
@playwright/test@1.66.1
@radix-ui/react-compose-refs@1.1.7
@radix-ui/react-context@1.3.2
@radix-ui/react-dialog@1.3.8
@radix-ui/react-dismissable-layer@1.3.1
@radix-ui/react-focus-guards@1.2.4
@radix-ui/react-focus-scope@1.4.1
@radix-ui/react-id@1.1.9
@radix-ui/react-portal@1.3.3
@radix-ui/react-presence@1.1.17
@radix-ui/react-primitive@2.2.6
@radix-ui/react-slot@1.5.6
@radix-ui/react-use-callback-ref@1.1.9
@radix-ui/react-use-controllable-state@1.3.6
@radix-ui/react-use-effect-event@0.0.9
@radix-ui/react-use-layout-effect@1.1.8
@radix-ui/utils@0.0.8
@reduxjs/toolkit@2.17.0
@rolldown/pluginutils@1.0.0-rc.3
@rollup/plugin-babel@6.1.0
@rollup/plugin-node-resolve@16.1.0
@rollup/plugin-replace@6.1.0
@rollup/plugin-terser@1.1.0
@rollup/pluginutils@5.6.1
@rollup/rollup-darwin-arm64@4.71.1
@standard-schema/spec@1.1.0
@standard-schema/utils@0.3.0
@tailwindcss/node@4.3.5
@tailwindcss/oxide-darwin-arm64@4.3.5
@tailwindcss/oxide-wasm32-wasi@4.3.5
@tailwindcss/oxide@4.3.5
@tailwindcss/vite@4.3.5
@tanstack/query-core@5.109.0
@tanstack/react-query@5.109.0
@testing-library/dom@10.4.2
@testing-library/react@16.3.3
@trickfilm400/rollup-plugin-off-main-thread@3.0.0-pre1
@tybys/wasm-util@0.10.3
@types/aria-query@5.0.4
@types/babel__core@7.20.5
@types/babel__generator@7.27.1
@types/babel__template@7.4.4
@types/babel__traverse@7.28.0
@types/chai@5.2.3
@types/d3-array@3.2.2
@types/d3-color@3.1.3
@types/d3-ease@3.0.2
@types/d3-interpolate@3.0.4
@types/d3-path@3.1.1
@types/d3-scale@4.0.9
@types/d3-shape@3.2.0
@types/d3-time@3.0.4
@types/d3-timer@3.0.2
@types/deep-eql@4.0.2
@types/estree@1.0.11
@types/json-schema@7.0.15
@types/node@24.19.5
@types/react-dom@19.3.0
@types/react@19.3.4
@types/resolve@1.20.2
@types/set-cookie-parser@2.4.10
@types/statuses@2.0.6
@types/trusted-types@2.0.7
@typescript-eslint/eslint-plugin@8.79.0
@typescript-eslint/parser@8.79.0
@typescript-eslint/project-service@8.79.0
@typescript-eslint/scope-manager@8.79.0
@typescript-eslint/tsconfig-utils@8.79.0
@typescript-eslint/type-utils@8.79.0
@typescript-eslint/types@8.79.0
@typescript-eslint/typescript-estree@8.79.0
@typescript-eslint/utils@8.79.0
@typescript-eslint/visitor-keys@8.79.0
@vitejs/plugin-react@5.2.0
@vitest/expect@4.1.12
@vitest/mocker@4.1.12
@vitest/pretty-format@4.1.12
@vitest/runner@4.1.12
@vitest/snapshot@4.1.12
@vitest/spy@4.1.12
@vitest/utils@4.1.12
acorn-jsx@5.3.2
acorn@8.19.2
agent-base@6.0.2
agent-base@7.1.4
ajv@6.15.1
ajv@8.21.0
ansi-regex@5.0.1
ansi-styles@4.3.0
ansi-styles@5.2.0
argparse@2.0.1
aria-query@5.3.0
array-buffer-byte-length@1.0.2
arraybuffer.prototype.slice@1.0.4
assertion-error@2.0.1
async-function@1.0.0
async-generator-function@1.0.0
async@3.2.6
asynckit@0.4.0
at-least-node@1.0.0
available-typed-arrays@1.0.7
axios@1.23.0
babel-plugin-polyfill-corejs2@0.4.17
babel-plugin-polyfill-corejs3@0.14.2
babel-plugin-polyfill-regenerator@0.6.8
balanced-match@1.0.2
balanced-match@4.0.4
baseline-browser-mapping@2.11.46
bidi-js@1.1.0
brace-expansion@1.1.22
brace-expansion@2.1.8
brace-expansion@5.1.6
browserslist@4.30.0
buffer-from@1.1.2
call-bind-apply-helpers@1.0.2
call-bind@1.0.9
call-bound@1.0.4
callsites@3.1.0
caniuse-lite@1.0.30001835
chai@6.3.0
chalk@4.1.2
class-variance-authority@0.7.1
cli-width@4.1.0
cliui@8.0.1
clsx@2.1.1
color-convert@2.0.1
color-name@1.1.4
combined-stream@1.0.8
commander@2.20.3
common-tags@1.8.2
concat-map@0.0.1
convert-source-map@2.0.0
cookie@1.1.1
core-js-compat@3.52.0
cross-spawn@7.1.2
crypto-random-string@2.0.0
css-tree@3.2.1
cssstyle@5.3.7
csstype@3.2.4
d3-array@3.2.5
d3-color@3.1.1
d3-ease@3.0.2
d3-format@3.1.3
d3-interpolate@3.0.2
d3-path@3.1.1
d3-scale@4.0.3
d3-shape@3.2.1
d3-time-format@4.1.1
d3-time@3.1.1
d3-timer@3.0.2
data-urls@6.0.1
data-view-buffer@1.0.2
data-view-byte-length@1.0.2
data-view-byte-offset@1.0.1
date-fns@4.4.0
debug@4.4.3
decimal.js-light@2.5.1
decimal.js@10.6.0
deep-is@0.1.4
deepmerge@4.3.1
define-data-property@1.1.4
define-properties@1.2.1
delayed-stream@1.0.0
dequal@2.0.3
detect-libc@2.1.2
detect-node-es@1.1.0
dexie-react-hooks@4.4.0
dexie@4.4.7
dom-accessibility-api@0.5.16
dunder-proto@1.0.1
ejs@3.1.10
electron-to-chromium@1.5.515
emoji-regex@8.0.0
enhanced-resolve@5.27.3
entities@9.0.0
es-abstract-get@1.0.0
es-abstract@1.24.2
es-define-property@1.0.1
es-errors@1.3.0
es-module-lexer@2.3.2
es-object-atoms@1.1.2
es-set-tostringtag@2.1.0
es-to-primitive@1.3.4
es-toolkit@1.54.0
esbuild@0.28.2
escalade@3.2.0
escape-string-regexp@4.0.0
eslint-plugin-react-hooks@5.2.0
eslint-scope@8.4.0
eslint-visitor-keys@3.4.3
eslint-visitor-keys@4.2.1
eslint-visitor-keys@5.0.1
eslint@9.39.5
espree@10.4.0
esquery@1.7.0
esrecurse@4.3.0
estraverse@5.3.0
estree-walker@2.0.2
estree-walker@3.0.3
esutils@2.0.3
eta@4.6.2
eventemitter3@5.0.4
expect-type@1.4.0
fake-indexeddb@6.2.9
fast-deep-equal@3.1.5
fast-json-stable-stringify@2.1.0
fast-levenshtein@2.0.6
fast-string-truncated-width@3.0.3
fast-string-width@3.0.2
fast-uri@3.1.9
fast-wrap-ansi@0.2.4
fdir@6.5.0
file-entry-cache@8.0.0
filelist@1.0.6
find-up@5.0.0
flat-cache@4.0.1
flatted@3.6.1
follow-redirects@1.16.3
for-each@0.3.5
foreground-child@3.3.1
form-data@4.0.7
fs-extra@9.1.0
fsevents@2.3.3
function-bind@1.1.2
function.prototype.name@1.2.0
functions-have-names@1.2.3
generator-function@2.0.1
gensync@1.0.0-beta.2
get-caller-file@2.0.5
get-intrinsic@1.3.2
get-nonce@1.0.1
get-own-enumerable-property-symbols@3.0.2
get-proto@1.0.1
get-symbol-description@1.1.0
glob-parent@6.0.2
glob@11.1.0
globals@14.0.0
globalthis@1.0.4
gopd@1.2.0
graceful-fs@4.2.12
graphql@16.16.0
has-bigints@1.1.0
has-flag@4.0.0
has-property-descriptors@1.0.2
has-proto@1.2.0
has-symbols@1.1.0
has-tostringtag@1.0.2
hasown@2.0.4
headers-polyfill@5.0.1
html-encoding-sniffer@6.0.0
http-proxy-agent@7.0.2
https-proxy-agent@5.0.2
https-proxy-agent@7.0.7
idb@7.1.1
ignore@5.3.2
ignore@7.0.18
immer@11.2.26
import-fresh@3.3.1
imurmurhash@0.1.4
internal-slot@1.1.0
internmap@2.0.3
is-array-buffer@3.0.5
is-async-function@2.1.1
is-bigint@1.1.0
is-boolean-object@1.2.2
is-callable@1.2.7
is-core-module@2.19.0
is-data-view@1.0.3
is-date-object@1.1.0
is-document.all@1.0.0
is-extglob@2.1.1
is-finalizationregistry@1.1.1
is-fullwidth-code-point@3.0.0
is-generator-function@1.1.2
is-glob@4.0.3
is-map@2.0.3
is-module@1.0.0
is-negative-zero@2.0.3
is-node-process@1.2.0
is-number-object@1.1.1
is-obj@1.0.1
is-potential-custom-element-name@1.0.1
is-regex@1.2.1
is-regexp@1.0.0
is-set@2.0.3
is-shared-array-buffer@1.0.4
is-stream@2.0.1
is-string@1.1.1
is-symbol@1.1.1
is-typed-array@1.1.15
is-weakmap@2.0.2
is-weakref@1.1.1
is-weakset@2.0.4
isarray@2.0.5
isexe@2.0.0
jackspeak@4.2.3
jake@10.9.4
jiti@2.7.0
js-tokens@4.0.0
js-yaml@4.3.3
jsdom@27.4.0
jsesc@3.1.0
json-buffer@3.0.1
json-schema-traverse@0.4.1
json-schema-traverse@1.0.0
json-stable-stringify-without-jsonify@1.0.1
json5@2.2.3
jsonfile@6.2.1
jsonpointer@5.0.1
keyv@4.5.4
leven@3.1.0
levn@0.4.1
lightningcss-darwin-arm64@1.33.0
lightningcss@1.33.0
locate-path@6.0.0
lodash.debounce@4.0.8
lodash.merge@4.6.2
lru-cache@11.6.8
lru-cache@5.1.1
lucide-react@0.552.0
lz-string@1.5.0
magic-string@0.30.21
magic-string@1.5.4
math-intrinsics@1.1.0
mdn-data@2.27.1
mime-db@1.52.0
mime-types@2.1.35
minimatch@10.2.6
minimatch@11.0.30
minimatch@3.1.5
minimatch@5.1.9
minipass@7.1.3
ms@2.1.3
msw@2.15.0
mute-stream@3.0.0
nanoid@3.3.20
natural-compare@1.4.0
node-releases@2.0.71
object-inspect@1.14.0
object-keys@1.1.1
object.assign@4.1.7
obug@2.2.1
optionator@0.9.4
outvariant@1.4.3
own-keys@1.0.2
p-limit@3.1.0
p-locate@5.0.0
package-json-from-dist@1.0.1
parent-module@1.0.1
parse5@8.1.1
path-exists@4.0.0
path-key@3.1.1
path-parse@1.0.7
path-scurry@2.0.2
path-to-regexp@6.3.0
pathe@2.0.3
picocolors@1.1.1
picomatch@4.0.7
playwright-core@1.66.1
playwright@1.66.1
possible-typed-array-names@1.1.0
postcss@8.5.35
prelude-ls@1.2.1
prettier@3.10.3
pretty-bytes@5.6.0
pretty-bytes@6.1.1
pretty-format@27.5.1
punycode@2.3.1
react-dom@19.3.1
react-hook-form@7.94.0
react-is@17.0.2
react-is@19.3.1
react-redux@9.3.3
react-refresh@0.18.0
react-remove-scroll-bar@2.3.9
react-remove-scroll@2.7.2
react-router-dom@7.18.8
react-router@7.18.8
react-style-singleton@2.2.3
react@19.3.1
recharts@3.11.3
redux-thunk@3.1.0
redux@5.0.1
reflect.getprototypeof@1.0.10
regenerate-unicode-properties@10.3.0
regenerate@1.5.0
regexp.prototype.flags@1.5.4
regexpu-core@6.6.0
regjsgen@0.9.0
regjsparser@1.0.2
require-directory@2.1.1
require-from-string@2.0.2
reselect@5.2.0
reselect@5.4.0
resolve-from@4.0.0
resolve@1.22.14
rettime@0.11.13
rollup@4.71.1
safe-array-concat@1.1.4
safe-push-apply@1.0.0
safe-regex-test@1.1.0
saxes@6.0.0
scheduler@0.28.0
semver@6.3.2
semver@7.8.6
serialize-javascript@7.1.7
set-cookie-parser@2.7.3
set-cookie-parser@3.2.3
set-function-length@1.2.2
set-function-name@2.0.2
set-proto@1.0.0
shebang-command@2.0.0
shebang-regex@3.0.0
side-channel-list@1.0.1
side-channel-map@1.0.1
side-channel-weakmap@1.0.2
side-channel@1.1.1
siginfo@2.0.0
signal-exit@4.1.0
smob@1.6.2
sonner@2.0.8
source-map-js@1.3.0
source-map-support@0.5.21
source-map@0.6.1
source-map@0.8.0
stackback@0.0.2
statuses@2.0.2
std-env@4.3.0
stop-iteration-iterator@1.1.0
strict-event-emitter@0.5.1
string-width@4.2.3
string.prototype.matchall@4.1.0
string.prototype.trim@1.2.11
string.prototype.trimend@1.0.10
string.prototype.trimstart@1.0.8
stringify-object@3.3.0
strip-ansi@6.0.1
strip-comments@2.0.1
strip-json-comments@3.1.1
supports-color@7.2.0
supports-preserve-symlinks-flag@1.0.0
symbol-tree@3.2.4
tagged-tag@1.0.0
tailwind-merge@3.7.3
tailwindcss@4.3.5
tapable@2.3.6
temp-dir@2.0.0
tempy@0.6.0
terser@5.51.4
tiny-invariant@1.3.3
tinybench@2.9.0
tinyexec@1.6.0
tinyglobby@0.2.17
tinyrainbow@3.2.1
tldts-core@7.6.10
tldts@7.6.10
tough-cookie@6.1.1
tr46@6.0.0
ts-api-utils@2.5.1
tslib@2.8.1
tslib@2.9.1
type-check@0.4.0
type-fest@0.16.0
type-fest@5.10.0
typed-array-buffer@1.0.3
typed-array-byte-length@1.0.3
typed-array-byte-offset@1.0.5
typed-array-length@1.0.8
typescript-eslint@8.79.0
typescript@5.9.3
unbox-primitive@1.1.0
undici-types@7.24.6
unicode-canonical-property-names-ecmascript@2.0.1
unicode-match-property-ecmascript@2.0.0
unicode-match-property-value-ecmascript@2.2.1
unicode-property-aliases-ecmascript@2.2.0
unique-string@2.0.0
universalify@2.0.1
until-async@3.0.3
upath@1.2.0
update-browserslist-db@1.4.1
uri-js@4.4.1
use-callback-ref@1.3.3
use-sidecar@1.1.3
use-sync-external-store@1.7.0
victory-vendor@38.2.1
vite-plugin-pwa@2.0.0
vite@7.3.8
vitest@4.1.12
w3c-xmlserializer@5.0.0
webidl-conversions@8.0.1
whatwg-mimetype@4.0.0
whatwg-mimetype@5.0.0
whatwg-url@15.1.0
which-boxed-primitive@1.1.1
which-builtin-type@1.2.1
which-collection@1.0.2
which-typed-array@1.1.24
which@2.0.2
why-is-node-running@2.3.0
word-wrap@1.2.5
workbox-background-sync@7.4.1
workbox-broadcast-update@7.4.1
workbox-build@7.4.1
workbox-cacheable-response@7.4.1
workbox-core@7.4.1
workbox-expiration@7.4.1
workbox-google-analytics@7.4.1
workbox-navigation-preload@7.4.1
workbox-precaching@7.4.1
workbox-range-requests@7.4.1
workbox-recipes@7.4.1
workbox-routing@7.4.1
workbox-strategies@7.4.1
workbox-streams@7.4.1
workbox-sw@7.4.1
workbox-window@7.4.1
wrap-ansi@7.0.0
ws@8.23.4
xml-name-validator@5.0.0
xmlchars@2.2.0
y18n@5.0.8
yallist@3.1.1
yargs-parser@21.1.1
yargs@17.7.3
yocto-queue@0.1.0
zod@4.6.7
zustand@5.1.1
```

</details>

## Appendix B · Project tree

The parent workspace contains this frontend directory. The tree includes empty directories and this audit delivery. Dependency, build, version control, test output and generated cache directories are excluded.

```text
frontend/
├── docs/
│   ├── audit/
│   │   ├── screenshots/
│   │   │   ├── 01-login.png
│   │   │   ├── 02-dashboard.png
│   │   │   ├── 03-products.png
│   │   │   ├── 04-inventory.png
│   │   │   ├── 05-pos.png
│   │   │   ├── 06-settings.png
│   │   │   ├── 07-add-product.png
│   │   │   ├── 08-pos-phone.png
│   │   │   ├── 09-dashboard-dark.png
│   │   │   ├── 10-inventory-tablet.png
│   │   │   └── 11-products-phone.png
│   │   ├── API_READINESS.md
│   │   ├── MODULE_STATUS.md
│   │   ├── NEXT_DEVELOPMENT_PLAN.md
│   │   ├── PROJECT_STATUS_REPORT.md
│   │   ├── TECHNICAL_AUDIT.md
│   │   └── UI_UX_AUDIT.md
│   ├── API_CONTRACTS.md
│   ├── ARCHITECTURE.md
│   ├── DEPLOYMENT.md
│   └── IMPLEMENTATION_PROGRESS.md
├── public/
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── icon.svg
│   ├── offline.html
│   └── warehouse.svg
├── scripts/
│   ├── check-dist.mjs
│   └── icons.mjs
├── src/
│   ├── api/
│   │   ├── client.ts
│   │   ├── endpoints.ts
│   │   └── interceptors.ts
│   ├── app/
│   │   ├── App.tsx
│   │   ├── PWA.tsx
│   │   ├── navigation.ts
│   │   ├── providers.tsx
│   │   └── router.tsx
│   ├── assets/
│   ├── components/
│   │   ├── charts/
│   │   │   └── Trends.tsx
│   │   ├── forms/
│   │   │   └── Editor.tsx
│   │   ├── shared/
│   │   │   ├── Common.tsx
│   │   │   └── Directory.tsx
│   │   ├── tables/
│   │   │   └── Table.tsx
│   │   └── ui/
│   │       ├── button.tsx
│   │       └── dialog.tsx
│   ├── config/
│   │   ├── branding.ts
│   │   ├── env.ts
│   │   └── index.ts
│   ├── constants/
│   │   └── access.ts
│   ├── features/
│   │   ├── accounting/
│   │   │   ├── Accounting.tsx
│   │   │   └── ledger.ts
│   │   ├── attendance/
│   │   │   ├── Attendance.tsx
│   │   │   └── time.ts
│   │   ├── auth/
│   │   │   ├── Auth.tsx
│   │   │   └── Demo.tsx
│   │   ├── billing/
│   │   │   ├── Billing.tsx
│   │   │   ├── Preview.tsx
│   │   │   └── print.css
│   │   ├── branches/
│   │   │   └── Branches.tsx
│   │   ├── categories/
│   │   │   └── Categories.tsx
│   │   ├── customers/
│   │   │   └── Partners.tsx
│   │   ├── dashboard/
│   │   │   └── Dashboard.tsx
│   │   ├── employees/
│   │   │   └── Employees.tsx
│   │   ├── inventory/
│   │   │   ├── Inventory.tsx
│   │   │   └── stock.ts
│   │   ├── payments/
│   │   │   └── Ledger.tsx
│   │   ├── pos/
│   │   │   ├── Basket.tsx
│   │   │   ├── Shift.tsx
│   │   │   ├── Terminal.tsx
│   │   │   ├── pos.css
│   │   │   └── useCart.ts
│   │   ├── products/
│   │   │   └── Products.tsx
│   │   ├── purchases/
│   │   │   ├── Purchases.tsx
│   │   │   └── logic.ts
│   │   ├── reports/
│   │   │   └── Reports.tsx
│   │   ├── returns/
│   │   ├── sales/
│   │   │   └── transactions.ts
│   │   ├── settings/
│   │   │   ├── Hardware.tsx
│   │   │   ├── Roles.tsx
│   │   │   └── Settings.tsx
│   │   ├── suppliers/
│   │   ├── taxation/
│   │   │   └── calculation.ts
│   │   └── warehouses/
│   ├── hardware/
│   │   ├── simulators/
│   │   │   └── devices.ts
│   │   ├── barcode.ts
│   │   ├── bridgeClient.ts
│   │   ├── cashDrawer.ts
│   │   └── printer.ts
│   ├── hooks/
│   │   └── useData.tsx
│   ├── layouts/
│   │   ├── AuthLayout.tsx
│   │   └── DashboardLayout.tsx
│   ├── mocks/
│   │   ├── fixtures/
│   │   │   ├── users.ts
│   │   │   └── workspace.ts
│   │   ├── handlers/
│   │   │   ├── auth.ts
│   │   │   └── data.ts
│   │   ├── browser.ts
│   │   └── state.ts
│   ├── offline/
│   │   ├── repositories/
│   │   │   └── sales.ts
│   │   ├── sync/
│   │   │   ├── Sync.tsx
│   │   │   └── send.ts
│   │   ├── database.ts
│   │   └── types.ts
│   ├── stores/
│   │   └── session.ts
│   ├── styles/
│   │   ├── base.css
│   │   ├── data.css
│   │   └── layout.css
│   ├── types/
│   │   └── domain.ts
│   ├── utils/
│   │   ├── cn.ts
│   │   ├── files.ts
│   │   └── format.ts
│   └── main.tsx
├── tests/
│   ├── access.test.tsx
│   ├── accounts.test.ts
│   ├── app.e2e.ts
│   ├── env.test.ts
│   ├── format.test.ts
│   ├── hardware.test.ts
│   ├── offline.test.ts
│   ├── purchases.test.ts
│   ├── sales.test.ts
│   ├── stock.test.ts
│   └── table.test.tsx
├── .env.development
├── .env.example
├── .env.production
├── .env.test
├── .gitignore
├── .prettierrc
├── README.md
├── components.json
├── eslint.config.js
├── index.html
├── package-lock.json
├── package.json
├── playwright.config.ts
├── tsconfig.json
└── vite.config.ts
```

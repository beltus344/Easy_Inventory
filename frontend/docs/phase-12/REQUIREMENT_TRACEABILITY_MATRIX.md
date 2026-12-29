# Original requirement traceability

Original Easy Inventory frontend master prompt supplied as text, lines 1–810. Each group applies the same classification to the named requirements. Ranges include intervening whitespace. Section 7 covers the requested tree as a single architecture constraint. Process and scope instructions are included. [Phase 12 scope](../../../docs/architecture/PHASE_12_MASTER_PROMPT.md) and [additional acceptance gaps](FEATURE_GAP_REPORT.md) are tracked separately.

Paths are relative to `frontend/src/` unless referring to a frontend configuration, script or document. A bare test name identifies `tests/<name>.test.ts` or `.tsx`. A name ending in `.e2e` identifies `tests/<name>.e2e.ts`. See the [test report](FINAL_TEST_REPORT.md) for the executed set. “Implemented and tested” is limited to the stated behavior and simulated data. Screenshots and route loads alone do not establish transactional correctness. A missing assertion inside a partial group is stated in the acceptance column.


## 1 · Scope and identity

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|5-13 15-16 22 810|Role and working frontend · Indian retail ERP · Functional workflows · Business scope · Retail shops · Supermarkets · Small and medium businesses · Integration readiness|Partially implemented|features/pos, products, billing, purchases|app.e2e, acceptance.e2e|Complete a retail day and reconcile each linked document. Backend and physical gates remain.|
|17-18 21|Restaurants · Cafes · Hotels|Deferred industry extension|features/pos|Industry matrix|Approve a separate service, kitchen or room workflow before testing it.|
|19-20|Wholesale businesses · Warehouses|Partially implemented|features/customers, inventory|stock, scanner|Support basic sites and wholesale prices. Require tier, bin and fulfillment rules.|
|24-26 30 73-77 808|Single self-hosted installation · No SaaS or public registration · Frontend only · Stable compatible dependencies · Exclude unrelated stacks · No Docker requirement · Fixed stack and scope|Implemented and tested|app/router.tsx, package.json|app.e2e, final checks|Verify a single private login and local startup without server, Docker or cloud credentials.|
|28|Future service stack|Backend-dependent|api/client.ts|Integration plan|Demonstrate authenticated DRF operations against the proposed service stack.|
|34-35 37-38|Exact product name · Application description · Package slug · Configured branding|Implemented and tested|config/branding.ts, config/env.ts, package.json|env, acceptance.e2e|Use the validated application identity in metadata, titles and package.|
|36 39 41 43|Tagline · Brand on all surfaces · Replaceable glyph · Remove placeholder names|Partially implemented|config/branding.ts, layouts, vite.config.ts|layout.e2e, screenshots|Consistent glyph, title and wording on supported routes. Tagline uses sentence case. Verify installed icon and OS surfaces on target devices.|
|40|Separate issuer identity|Implemented and tested|features/billing/snapshot.ts|snapshot, phase11.e2e|A trading name edit must leave prior prints unchanged.|
|42|Preserve EasyInventoryDB|Implemented and tested|offline/database.ts|sync|Upgrade without dropping cart, sale or ownership.|

## 2 · Stack

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|49-52 54-71|React · TypeScript with strict mode · Vite · Tailwind CSS v4 · Lucide React · React Router · Zustand · TanStack Query · Axios · React Hook Form · Zod · Dexie.js · Dexie React Hooks · IndexedDB · Vite Plugin PWA · Recharts · Mock Service Worker (MSW) · Sonner · date-fns · Vitest · React Testing Library · Playwright|Implemented and tested|package.json, tsconfig.json, vite.config.ts, app/providers.tsx|final checks|Install the locked stack and execute real workflows on the pinned tools. Build confirms integration, not every library API.|
|53|shadcn/ui|Implemented and tested|components.json, components/ui/button.tsx, dialog.tsx|layout.e2e|Keep the configured local controls and verify Radix focus return.|

## 3 · Design

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|81-87 110-112|Enterprise interface · Compact and information-dense layout · Clean typography and consistent spacing · Professional neutral color palette · Visual restraint · Shared design system|Partially implemented|styles/base.css, layout.css, data.css|screenshots, layout.e2e|Retain compact hierarchy, consistent spacing and neutral surfaces. Visual acceptance on actual terminals remains.|
|88 90 93 96-98 100 102 107-108|Light and dark mode · Responsive header · Branch selector · Online/offline connectivity indicator · Pending synchronization indicator · Reusable data tables · Pagination · Confirmation dialogs · Responsive desktop, tablet, and mobile layouts · Touchscreen-friendly POS interface|Implemented and tested|layouts/DashboardLayout.tsx, components/tables, features/pos|app.e2e, layout.e2e, phase11.e2e, table|Exercise theme, mobile menu, location, queue, tables, confirmation and checkout without page overflow. Validate real touch hardware separately.|
|92|Global search interface|Implemented and tested|layouts/DashboardLayout.tsx|acceptance.e2e|Search by barcode with Ctrl+K and open the matching product.|
|89 91 95 103-104 106|Collapsible sidebar · Breadcrumb navigation · User profile dropdown · Skeleton loading states · Empty states · Toast notifications|Implemented but untested|layouts/DashboardLayout.tsx, components/shared, components/tables|No dedicated assertions|Verify collapse and restoration, breadcrumbs, profile, loaders, empty state and success toast.|
|94|Notification panel|Partially implemented|features/settings/alerts.ts, layouts/DashboardLayout.tsx|modules|Low-stock alerts and session read state work. Persistent recipient feed remains.|
|99|Advanced filtering and sorting|Partially implemented|components/tables/Table.tsx|table, benchmark|Search, exact column filtering and sorting work. Verify compound filters and numeric ordering at the service.|
|101 105|Accessible form controls · Error states|Partially implemented|components/forms/Editor.tsx, components/ui/dialog.tsx|layout.e2e, acceptance.e2e|Require labelled keyboard operation, retained input on failure and focus return. Full assistive testing remains.|
|114|Locale and tax terminology|Implemented and tested|utils/format.ts, features/taxation|format, retail, accounts|Preserve INR, India-local dates and tax labels.|

## 4–5 · Access and layouts

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|118-122 126-133 137-147 151-155|Guest landing · Role landing · One portal · Super Admin · Business Owner · Business Admin · Manager · Accountant · Inventory Manager · Cashier · Employee · Login page · Forgot password interface · Reset password interface · Protected routes · Permission-based routes · Permission-based sidebar navigation · Permission-based action buttons · Unauthorized access page · Logout functionality · Mock authentication · Session restoration · Central grants · Demo users · Production exclusion|Implemented and tested|app/router.tsx, features/auth, constants/access.ts, mocks|app.e2e, permissions, acceptance.e2e, phase11.e2e|Require common sign-in, role landing, direct-URL denial, recovery, grant handling, reload, logout and production exclusion.|
|148|User profile|Partially implemented|features/auth/Auth.tsx|app.e2e|Profile identifies user and supports password change. Editable account profile and provisioning remain.|
|149|Change password interface|Implemented but untested|features/auth/Auth.tsx|No change-password submission test|Check rejection of the wrong current password and success in a controlled session.|
|157 159|No stored secrets · Server authorization boundary|Implemented and tested|stores/session.ts, offline/privacy.ts, config/index.ts|recovery, acceptance.e2e, security review|Check storage, bundle and production login. Enforce permissions again on the server.|
|165-168|AuthLayout · DashboardLayout · POSLayout · EmployeeLayout|Implemented and tested|layouts/AuthLayout.tsx, DashboardLayout.tsx, app/router.tsx|app.e2e, phase11.e2e|Load sign-in, dashboard, terminal and employee frames as the intended roles.|
|170 172|Dashboard composition · POS usability|Partially implemented|layouts/DashboardLayout.tsx, features/pos|layout.e2e, acceptance.e2e|Exercise mobile navigation and scanner checkout. Full keyboard and physical touchscreen review remains.|

## 6 · Dashboard

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|178 180-190 194-196|Role-aware content · Today's sales · Monthly sales · Total purchases · Total products · Available stock · Low-stock products · Out-of-stock products · Total customers · Outstanding payments · Expenses · Profit summaries · Payment method breakdown · Branch-wise performance · Date range filters|Partially implemented|features/dashboard/Dashboard.tsx, components/charts/Trends.tsx|accounts, catalog, permissions, acceptance.e2e, benchmark|Reconcile scoped, dated summary values to the underlying rows. Visible rollups and component sums are covered unevenly. Profit is estimated.|
|191-193|Recent transactions · Sales charts · Purchase charts|Implemented and tested|features/dashboard, components/charts|layout.e2e, benchmark|Render sales and purchase chart axes and resolve a known recent receipt after a dataset change.|

## 6 · Catalog

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|202-206 211-212 214-215 219 222-223|Product listing · Add product · Edit product · Product details · Product archive · SKU · Barcode · Purchase price · Selling price · Product variants · Minimum stock level · Product import/export interfaces|Implemented and tested|features/products, features/pos/scanner.ts|app.e2e, phase11.e2e, acceptance.e2e, catalog, scanner|Create, edit and reload a SKU. Resolve exact aliases and variants. Reject ambiguity and stocked archive. Preview and commit validated CSV.|
|207-208 213 218|Categories · Subcategories · Product images · HSN/SAC|Implemented but untested|features/categories, features/products/Products.tsx, components/forms|No targeted field edit test|Verify parent selection, image bounds and persistence of tax code on edit.|
|209-210 220-221|Brands · Units · Batch tracking · Expiry tracking|Partially implemented|features/products, features/inventory, features/purchases|catalog, retail, acceptance.e2e|Brand and unit are fields. Lots and expiry are captured per SKU or receipt. Multi-lot, serial custody and broader conversions remain.|
|216-217|Wholesale price · GST rate|Implemented and tested|features/taxation/calculation.ts, features/products|sales, retail, catalog|Persist prices, validate supported GST rates and apply a customer price to a cart. Verify tier policy separately.|

## 6 · Inventory and sites

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|229-230 233-237 241|Stock overview · Stock movements · Stock adjustments · Opening stock · Stock transfers · Low-stock alerts · Damaged stock · Inventory audit|Implemented and tested|features/inventory, features/settings/alerts.ts|stock, valuation, modules, acceptance.e2e|Post opening quantity, final count or damage and verify availability and movement. Reconcile transfers and threshold alerts.|
|231-232 238 240|Stock in · Stock out · Wastage · Inventory history|Partially implemented|features/inventory/Inventory.tsx, stock.ts|stock, valuation, acceptance.e2e|Exercise each stock-in and stock-out UI path and verify reference, history and negative-stock rejection.|
|239|Stock valuation|Requires approved financial policy|features/inventory/valuation.ts|valuation|Agree valuation method. Current cost projection survives archive protection and site moves.|
|242|Batch and expiry tracking|Partially implemented|features/inventory/Inventory.tsx|retail|Confirm per-lot balances, expired inventory and disposition rules before live use.|
|248-251|Branch listing · Branch creation and editing · Warehouse listing · Warehouse creation and editing|Partially implemented|features/branches, features/settings/Setup.tsx|acceptance.e2e|Setup creates linked sites. Require edit, archive and restricted-site scenarios.|
|252-254|Warehouse-wise stock · Stock transfer requests · Transfer approvals|Partially implemented|features/branches, features/inventory/stock.ts|stock, phase11.e2e, scanner|Verify warehouse quantity, valid site and paired transfer effects without overdraw.|
|255|Transfer history|Implemented but untested|features/inventory/Inventory.tsx|No dedicated history assertion|Retain pending and approved references and both movement legs.|

## 6 · Buying and partners

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|261-264 266-268|Purchase orders · Purchase invoices · Goods receiving · Purchase returns · Supplier payments · Purchase tax summaries · Purchase order details|Implemented and tested|features/purchases, features/payments|purchases, retail, app.e2e, acceptance.e2e|Approve, receive only remaining units, check invoice GST, record payment and reverse eligible goods once. Return coverage includes unit simulations.|
|265 274 278-281 287 291-293|Purchase history · Supplier listing · Supplier ledger · Purchase history · Outstanding payments · Supplier payment history · Customer listing · Customer ledger · Purchase history · Outstanding balances|Partially implemented|features/customers/Partners.tsx, features/payments/Ledger.tsx|catalog, cash, acceptance.e2e|Verify activity, payment and statement totals for both sides across sites. CSV presence is checked. Full per-period reconciliation remains.|
|275-277 288-290|Supplier creation and editing · GSTIN · Contact details · Customer creation and editing · Contact information · GSTIN|Implemented but untested|features/customers/Partners.tsx, components/forms/Editor.tsx|No dedicated round-trip test|Validate required phone, optional GSTIN, address and email on create and edit.|
|294|Customer-specific pricing|Partially implemented|features/taxation/calculation.ts, features/customers|sales, retail|Retail, wholesale and customer discount supported. Contract-specific tiers are deferred.|

## 6 · POS

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|298|Functional checkout|Partially implemented|features/pos, features/sales|app.e2e, acceptance.e2e|Accept demo checkout scenarios subject to settlement, security and device gates.|
|302-305 307-308 310-319 321-328 331-332 334|Product search · Barcode input · Keyboard-wedge scanner support · Product grid · Shopping cart · Quantity controls · Discounts · Coupons · Customer selection · GST calculations · Cash payments · UPI payments · Card payments · Split payments · Hold cart · Resume cart · Checkout · Receipt preview · Thermal receipt layout for 58mm and 80mm · Cashier shift opening · Cashier shift closing · Cash reconciliation · Sales history · Returns and refunds · Offline checkout · Pending synchronization status · Honest simulations|Implemented and tested|features/pos, features/sales, features/payments, offline|scanner, sales, cash, retail, app.e2e, phase11.e2e, acceptance.e2e|Scan exactly, hold and resume, apply discounts, split simulated payment, preserve checkout through refresh, print, reverse, collect, reconcile and queue. Only full reversals are covered.|
|306 320 330|Category filters · Cancel cart · Full-screen mode|Implemented but untested|features/pos/Terminal.tsx, Basket.tsx|No dedicated category, cancel or fullscreen test|Check category reset, confirmed cancellation, fullscreen denial and return focus.|
|309 329|Price override with permission · Keyboard shortcuts|Partially implemented|features/pos, constants/access.ts|permissions, layout.e2e, retail|Check grant, scanner suffix and repriced totals. Test grant revocation, F2, F4 and mixed keyboard input on installed terminals.|

## 6 · Billing

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|340-346 349-356|Invoice listing · Create invoice · Invoice details · GST invoices · Normal invoices · Quotations · Proforma invoices · Sales receipts · Invoice preview · A4/A5 printable layouts · Invoice reprinting · Payment history · Outstanding balances · CGST, SGST, and IGST presentation · Tax-inclusive and tax-exclusive pricing|Implemented and tested|features/billing, features/sales, features/taxation|app.e2e, acceptance.e2e, snapshot, retail, cash, phase11.e2e|Exercise listing, checkout and preview, issue-time versus current balance, tender history, paper rules, taxes and later reprints. Estimate and zero-tax paths include unit coverage.|
|347-348|Credit notes · Debit notes|Requires approved financial policy|features/sales/transactions.ts|retail|Customer notes are signed adjustments. Approve linkage to originals, numbering and accounting effects.|

## 6 · Accounting

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|362-368 371-375 377|Income · Expenses · Cashbook · Bank accounts · Chart of accounts · Journal entries · General ledger · Accounts payable · Accounts receivable · Profit and loss · Balance sheet · Cash flow reports · Mark estimates|Requires approved financial policy|features/accounting, features/payments|accounts, cash, modules, screenshots|Demonstrate balanced debit and credit effects and clearly mark estimates. Require controlled opening balances, banking reconciliation, approved chart and closing periods.|
|369-370|Customer ledger · Supplier ledger|Partially implemented|features/payments/Ledger.tsx|catalog, acceptance.e2e|Validate complete partner histories, both directions of cash and as-of cutoffs.|

## 6 · Staff and devices

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|383-388 390|Employee listing · Employee profiles · Employee creation and editing · Departments · Designations · Employee status · Attendance history|Implemented but untested|features/employees, components/shared/Directory.tsx|No full HR editing test|Verify saved role-independent fields and attendance history from the selected employee.|
|389|Role assignment|Partially implemented|features/employees, mocks/state.ts|modules, permissions|Restrict elevated roles. Real account binding and deactivation require server identity.|
|391-392 401-405|Working hours · Employee self-service dashboard · Attendance logs · Check-in and check-out · Late arrival · Early departure · Working hours|Implemented and tested|features/attendance/time.ts, Attendance.tsx|accounts, app.e2e|Check self punch persistence, elapsed time, lateness and early departure in IST for one workday.|
|398-400 407-408|Biometric device listing · Device configuration · Employee-device mapping · Device synchronization status · Simulated biometric events|Partially implemented|features/attendance, hardware/simulators|modules, hardware|Unique serial and employee mapping checks exist. Exercise device assignment and simulated punch end to end.|
|406|Attendance reports|Implemented but untested|features/reports/Reports.tsx|No per-employee report assertion|Reconcile current filtered workdays to the ledger.|
|410|Simulation disclosure|Hardware-dependent|hardware/bridgeClient.ts|hardware|Keep physical events and biometric device data outside the demo.|

## 6 · Reports

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|416-420 422-430|Sales reports · Purchase reports · Inventory reports · Stock valuation · Warehouse reports · Customer reports · Supplier reports · Expense reports · Financial reports · Attendance reports · Cashier reports · Date filters · Branch filters · Export interfaces|Partially implemented|features/reports, features/accounting, components/tables/Table.tsx|hardware, accounts, valuation, acceptance.e2e|Check date and site scope, underlying module permissions, totals, pagination and exports for each report. Individual report parity is incomplete.|
|421|GST reports|Requires approved financial policy|features/reports, features/taxation|modules, retail|Show estimated splits and input and output tax. Approve tax treatment and filing separately.|

## 6 · Preferences

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|436 438-440 442-443 446 449|Business profile · GST configuration · Branch settings · Warehouse settings · Roles and permissions · Invoice settings · Payment settings · Appearance settings|Implemented and tested|features/settings, features/branches|app.e2e, acceptance.e2e, snapshot, permissions|Confirm private setup, role edit, theme, settings persistence and issue defaults.|
|437 444-445 448 450-451|Business logo · Printer settings · Barcode settings · Notification settings · Offline synchronization settings · Audit log interface|Partially implemented|features/settings, offline/sync|snapshot, modules, layout.e2e|Verify logo upload, printer and suffix edits, alerts, audit and manual sync individually after reload. Device preferences remain local simulations.|
|441|User management|Backend-dependent|features/settings/Settings.tsx, features/employees|permissions|Provision, suspend and revoke real accounts centrally. Directory and roles are mock data.|
|447|Hardware settings|Hardware-dependent|features/settings/Hardware.tsx|app.e2e, hardware|Require allowlisted pairing, permission, device-specific tests and failure reporting.|
|452|Backup settings interface|Partially implemented|features/settings/Settings.tsx, offline/RecoveryPanel.tsx|layout.e2e, recovery|Local JSON export and pending recovery are available. Scheduled backup and verified full restore remain.|

## 7 · Architecture

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|456-529 531|Feature-based tree including all requested subpaths · Colocated feature code|Partially implemented|src/, public/, ../docs/architecture/README.md|typecheck, build|Preserve the existing feature structure. Branches, Partners and billing share warehouse, supplier and return implementations. Empty placeholders and case-sensitive router.tsx are described in the source map. Keep boundaries maintainable without duplicating directories.|
|533|Component scope|Partially implemented|app/App.tsx, features/pos/Terminal.tsx|typecheck|Bootstrap is small. Terminal orchestration remains a candidate for incremental extraction with tests.|

## 8 · Local persistence

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|537 541-544 546-550 552-555 559-572 574-578 580 584|Dexie versioning · Products · Categories · Product variants · Stock balances · Tax rates · Price lists · Carts · Sales · Payments · Sync queue · Sync logs · Terminal settings · Invoice sequences · Database initialization · Schema versioning · Local repositories · Product catalog caching · Offline cart persistence · Offline sales persistence · Unique transaction IDs · Atomic local transactions · Pending synchronization queue · Retry management · Synchronization error handling · Conflict status · Manual synchronization · Automatic synchronization when the API becomes available · Offline UUIDs · Matching acknowledgment · Preserve stock deltas · Integer paise · Mock synchronization|Implemented and tested|offline/database.ts, repositories/sales.ts, sync|sync, offline, ownership, stress, recovery, phase11.e2e|Verify store registration, transactional checkout, migration, UUID replay, owner-scoped retries, conflict retention and projected stock. Cache contents vary by store.|
|545 551|Customers · POS shifts|Partially implemented|offline/repositories/sales.ts, privacy.ts|recovery, sync|Customer and shift stores exist. Refresh clears them for privacy. No independent offline account or shift restoration from these stores.|
|582|Authoritative service|Backend-dependent|api/contracts.ts|Transaction rules|Reprice and validate the posting atomically at the service.|

## 9 · PWA

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|588 592-594 596 598 602 606|Vite PWA · Web application manifest · Service worker · Application icons · Offline application shell · Static asset caching · Private cache exclusion · Production preview|Implemented and tested|vite.config.ts, public/, app/App.tsx|build, app.e2e, phase11.e2e|Generate manifest and icons. Reload the production login shell offline. Confirm cache isolation.|
|595 599-600 604|Installable application · Application update notification · Safe service worker update handling · Protect active work|Partially implemented|app/PWA.tsx, offline/update.ts|stress, layout.e2e|Delay updates for cart, held and queued work. Require actual installation, worker replacement and rollback on target browsers.|
|597|Offline fallback page|Partially implemented|public/offline.html, vite.config.ts|app.e2e|A standalone reconnect page is packaged. Workbox navigations use the login shell. The separate static page has no dedicated fallback routing test.|

## 10 · Client and mock service

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|610 640|DRF target · Migration|Backend-dependent|api/client.ts, hooks/useData.tsx|Integration plan|Validate a live session, resource adapters and posted commands before changing client traffic.|
|612-620 624-625 631-633 636 638 642|Central Axios · Environment base · TanStack Query · MSW · Fixture separation · GET · POST · Validation errors · Authentication errors · Permission errors · Request and response types · API v1 · Proposed endpoint inventory|Implemented and tested|api/, mocks/handlers, hooks/useData.tsx|contracts, permissions, acceptance.e2e, contract checks|Resolve central paths and current response shapes. Verify session and revision errors and denial. The proposed service inventory requires owner review.|
|626-630 634|PATCH · DELETE · Pagination · Filtering · Sorting · Server errors|Implemented and tested|mocks/handlers/data.ts|acceptance.e2e|Exercise PATCH and DELETE, pagination, ordering, search, stale write rejection and simulated 500 at the MSW boundary.|

## 11 · Hardware

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|646 648 650-655 659 661|Device abstraction · Simulated interfaces · Thermal printers · A4/A5 printers · Barcode scanners · Cash drawers · Biometric attendance devices · Weighing scales · Device status labels · No automatic connection|Implemented and tested|hardware/, features/settings/Hardware.tsx|hardware, app.e2e|Expose labelled device simulations without unsolicited connection. Verify each real device separately.|
|657|Preview and print|Implemented and tested|hardware/printer.ts, features/billing, features/products/Labels.tsx|app.e2e, acceptance.e2e|Render print rules, preview and browser print invocation on synthetic input. Inspect margins on paper before delivery.|

## 12 · Environment

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|665-680 682-686|Document example · VITE_APP_NAME · VITE_APP_SHORT_NAME · VITE_APP_DESCRIPTION · VITE_APP_VERSION · VITE_APP_ENV · VITE_API_BASE_URL · VITE_ENABLE_MOCK_API · VITE_ENABLE_OFFLINE · VITE_ENABLE_PWA · VITE_ENABLE_HARDWARE_SIMULATION · VITE_HARDWARE_BRIDGE_URL · VITE_DEFAULT_CURRENCY · VITE_DEFAULT_LOCALE · VITE_DEFAULT_TIMEZONE · Zod, modes, branding and README · Public values only · Production flags|Implemented and tested|config/env.ts, config/index.ts, vite.config.ts, README.md|env, format, acceptance.e2e, environment checks|Verify all 14 public settings, automatic storage, build metadata, credential exclusions and production overrides.|

## 13 · Quality and security

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|692-696 698 701 703-705 707|Strict TypeScript · Avoid unnecessary use of any · Reusable components · Centralized constants · Consistent naming conventions · Responsive design · Lazy-loaded feature routes · No hardcoded production URLs · No hardcoded production credentials · No exposed private secrets · No unnecessary dependencies|Implemented and tested|tsconfig.json, app/router.tsx, constants/, components/, scripts/check-dist.mjs|typecheck, lint, build, final checks|Validate strict types, locked versions, route chunks and high-signal secret checks. Static review has detection limits.|
|697 699-700 702 706 708-711 713|Accessible HTML · Proper error handling · Form validation · Error boundaries · No fake successful operations · No broken navigation · No unfinished buttons without an explanation · No duplicate business logic · No silent failure of IndexedDB transactions · Functional forms|Partially implemented|app/providers.tsx, components/forms, api/interceptors.ts, offline/|layout.e2e, acceptance.e2e, contracts, stress|Sample keyboard navigation, errors, validation, rollback and honest simulations. Verify every form failure path, empty state and boundary with assistive technologies. Some totals remain computed in multiple views.|

## 14 · Verification

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|719-731 733|Login flow · Protected routes · Role-based navigation · Permission checks · Product creation and editing · POS cart calculations · Discounts and tax presentation · Offline sale persistence · IndexedDB transactions · Synchronization retries · Duplicate transaction prevention behavior · Responsive layouts · Invoice and receipt previews · Verification gates|Implemented and tested|tests/, package.json|Final test report|Run all original cases plus regression cases and all four build gates. See test report for exact commands.|

## 15 · Deployment

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|737 741|Coolify preparation · npm ci|Implemented and tested|package-lock.json, docs/DEPLOYMENT.md|runtime review|Verify pinned runtime and lock graph. Clean installation verified. Rehearse deployment separately.|
|742-746 748 750 752|npm run dev · npm run build · npm run preview · Production output directory: dist/ · SPA routing fallback to index.html · Environment-based API configuration · No deployment · Deployment instructions|Implemented and tested|package.json, vite.config.ts, docs/DEPLOYMENT.md|build, app.e2e, acceptance.e2e|Run development and preview servers, produce dist and verify direct SPA navigation and API configuration locally. Preserve deployment instructions.|
|747|HTTPS|Backend-dependent|../docs/architecture/DEPLOYMENT.md|No live deployment|Verify TLS termination and secure cookie behavior on authorized infrastructure.|

## 16–17 · Delivery process

|Original lines|Requirement|Classification|Source|Evidence|Acceptance and residual gap|
|---|---|---|---|---|---|
|756-760 784 788-796 800 806|Controlled delivery · Preservation · Implementation plan · Progress record · Run the relevant tests · Run TypeScript checking · Run linting · Verify the production build · Fix discovered errors · Update implementation documentation · Summarize completed functionality and remaining limitations · Acceptance gates · Inspect workspace · Phased execution|Implemented and tested|docs/IMPLEMENTATION_PROGRESS.md, docs/phase-12/PLAN.md|final checks|Preserve the baseline, isolate changes, record stage results and distinguish remaining work.|
|762-782 802 804|Phase 1 · Phase 2 · Phase 3 · Phase 4 · Phase 5 · Phase 6 · Phase 7 · Phase 8 · Phase 9 · Phase 10 · Early offline and API design · Planning artifacts · Initial foundation|Partially implemented|docs/ARCHITECTURE.md, docs/IMPLEMENTATION_PROGRESS.md|Historical reports and current matrix|Phases 1–10 already exist. Test their current behavior above. Historical order of design work cannot be independently proven from this baseline.|

# Easy Inventory | Recommended next development plan

**29 December 2026 · Planning estimates only. No implementation or deployment authorized by this audit.**

## Decision

Start with the missing cash movement and the server trust boundary. Reconcile printed documents, inventory and register recovery before broadening workflows. Use the [verified sale trace](PROJECT_STATUS_REPORT.md) as the reference fixture. Passing the current 27 unit/component tests and 11 browser tests establishes a baseline. Those checks missed all five observed transaction and operator defects.

**Estimate assumptions.** Ranges are engineering person-days, including implementation, code review and developer tests. FE means frontend and BE means Django or associated backend engineering. QA is separate hands-on test effort. Estimates assume the existing React stack and a small first pilot, one currency, one example business and one same-origin deployment. They are proposed planning bounds, without a committed schedule. Procurement, tax or accounting advice, external provider onboarding, hardware certification, data migration, network setup and production operations are excluded. Re-estimate server work after domain and tenancy decisions. Work can overlap when dependencies permit.

## Ten priorities in suggested order

|Rank|Priority and outcome|FE days|BE days|QA days|Dependencies|
|---|---|---:|---:|---:|---|
|1|Critical C1 · Reconcile cash and shifts|3–5|3–6|2–3|Drawer ownership policy. Mock regression can start immediately|
|2|Critical C2 · Establish identity, scope and trusted API contracts|5–8|10–18|3–5|Role, tenant, location and session decisions. Start design alongside 1|
|3|High H4 · Make scans and selling site unambiguous|2–4|1–2|1–2|Scanner policy, site membership from 2 for final checks|
|4|High H2 · Reconcile archived stock and movements|3–5|5–9|2–3|Archive and adjustment policy, 2 for enforcement|
|5|High H1 · Preserve invoices and issue stable numbers|4–7|5–10|2–4|Document, tax and numbering policy, 2 and site selection|
|6|High H3 · Isolate offline data and recover blocked shifts|6–10|3–6|3–5|Identity and terminal model from 2, cash rules from 1|
|7|High C2 · Post transactions atomically and make replay safe|6–10|12–22|5–8|1–6 contracts, stock concurrency and document decisions|
|8|High · Reconcile purchasing, returns, GST and finance|7–12|12–22|4–7|4, 5 and 7, finance-approved opening balances and examples|
|9|Medium, high for touch tills · Improve mobile, accessibility and data volume handling|6–10|2–5|3–5|3 and 6 for register states, 2 for paged reads. Visual work can start earlier|
|10|Release gate · Prove production configuration and recovery|3–6|3–6|4–7|All relevant prior acceptance checks, staging authorization, target runtime and supported devices|

## Scope and acceptance checks

### 1. Reconcile cash and shifts

**Why.** An opening float of ₹100 stayed at ₹100 after a ₹695 simulated cash collection cleared a customer debt. `src/features/payments/Ledger.tsx` omitted shift and operator. A direct cash checkout did increase the expected balance.

**Work.** Define whether an event enters a drawer or a separately identified channel. Use one cash movement rule for register sales, invoice payments, account collections, supplier payouts, returns and expenses. Record operator, site, time, drawer, source document and reason. Disallow unexplained closed-shift movements.

**Accept when** the same-drawer test expects ₹795, split payments count only the cash portion, a card payment changes no drawer cash, and a refund or later collection is attributed to the proper receiving shift. Closing variance and reports must reconcile to movement history.

### 2. Establish identity, scope and API contracts

**Why.** The production preview lacks a session service. Browser simulation accepts editable rows, including elevated employee roles. The UI reads a broad workspace with minimal runtime validation.

**Work.** Agree on typed commands, response schemas, field errors, authorization decisions and a narrow first Django integration covering session, catalog and role-filtered reads. Replace generic row assertions at the boundary. Separate employee editing from account creation and role delegation. Review [the endpoint inventory and matrix](API_READINESS.md).

**Accept when** anonymous session bootstrap, CSRF, login, logout, recovery, expiry, inactive staff and 401/403 handling pass against a real test service. Exercise all eight roles across disjoint sites. A manager cannot grant unrestricted access. Unauthorized fields never reach a client, even through list and export flows.

### 3. Make scans and selling site unambiguous

**Why.** A partial barcode added the first of 15 results. “All locations” can silently resolve to the first branch. Both can change physical stock incorrectly.

**Work.** Separate exact scanner input from text suggestions. Treat an unknown or ambiguous match as a selection task. Pin the selling location and require confirmation when changing it with a live or held cart.

**Accept when** the full test barcode adds one correct SKU, the partial value adds none without selection, Enter and Tab behave consistently, unavailable products are identified, and reordering branches cannot redirect a sale.

### 4. Reconcile archived stock and movements

**Why.** Archiving one product removed 69 units worth ₹33,568.50 from Inventory without a movement. The valuation report still included it.

**Work.** Decide whether to block archiving with stock or retain balances in a clearly labeled inactive category. Share stock and threshold selectors. Preserve product identity on historical movements and warehouse IDs in reports. Define whether transfer approval requires a second person.

**Accept when** archive and restore have no unexplained valuation effect. Dashboard, Inventory and Reports tie out by location and date. Transfer decreases and increases match. Invalid or repeated receipts and transfers cannot overdraw balances.

### 5. Preserve invoices and issue stable numbers

**Why.** An old receipt changed seller after a business rename. The visible UUID prefix is provisional and the local counter does not assign final invoice numbers.

**Work.** Persist issued seller, customer, registration, site, line, tax, discount and rounding facts. Separate invoice issue from later payment activity. Define a provisional-to-final mapping that preserves the client ID and any printed reference through replay.

**Accept when** changing business, customer or product details cannot rewrite an issued document. Retry returns the same final number. Full and partial corrections link to the original. Preview and real supported paper sizes preserve amounts, long names and totals.

### 6. Isolate offline data and recover blocked shifts

**Why.** The next cashier saw zero pending while a prior operator’s sale blocked a shift. Personal and catalog records remain after logout. Local storage loss can remove unsent orders.

**Work.** Scope caches, live and held carts, queue and logs by business, terminal, location and operator as appropriate. Expose a privacy-safe terminal summary. Define supervisor-assisted recovery, authentication renewal and conflict handling. Prune obsolete cache rows safely. Add schema migrations, storage failure handling and single-writer coordination across tabs.

**Accept when** two operators can hand over without exposing another user’s data or losing a sale. Confirm behavior through refresh, browser restart, session expiry, storage refusal, failed migration, stale catalog, tab competition and a 409 conflict. Preserve unsent transactions through logout and upgrades. Document the limits of device-loss recovery.

### 7. Post transactions atomically and make replay safe

**Why.** Current mock replay compares the UUID and total. A repeated request with changed business content can receive a positive acknowledgment. The client supplies price, tax, stock effects and payments.

**Work.** Introduce server-side pricing, access and stock decisions. Commit sale, invoice, payments, stock, journal references and protected audit event atomically. Persist one result per scoped request ID and compare full business content. Separate permanent failures, authorization failures and retryable transport failures.

**Accept when** lost responses followed by replay create exactly one sale, stock effect and payment set. Equal-value payload changes conflict. Concurrent sales of the last item cannot silently overdraw. A malformed response leaves the queue intact. A confirmed adjustment returns canonical details and a traceable audit entry.

### 8. Reconcile purchasing, returns, GST and finance

**Why.** Seed purchases disagree with new tax arithmetic. Historical trading data has no opening movement chain. Journals use fixed account IDs. Existing returns only reverse whole transactions.

**Work.** Establish finance-reviewed scenarios and consistent opening stock, cash, tax, payables and receivables. Add order lines, partial receipts, linked quantity-limited returns, explicit tax treatment and bank mappings. Decide handling of adjustments, rounding and closed periods.

**Accept when** a fixture covering receipt, sale, split settlement, discount, partial return and refund balances across stock, tax, partner ledgers, drawer, journal and dashboard. Include odd paise and both regional tax modes. Obtain independent domain review before relying on financial or GST outputs.

### 9. Improve mobile, accessibility and scale

**Why.** Checkout was below the fold at 390 × 844, one remove target measured 16 px, and the 375 px product table needed 938 px of content width. Dashboard chart labels in dark mode were difficult to read.

**Work.** Keep checkout reachable, enlarge register controls, prioritize phone data, restore dialog focus and improve status colors, chart labels and Settings navigation. Define bounded paging, named search fields and report aggregation. Use the [eleven screenshots](UI_UX_AUDIT.md) for regression comparisons.

**Accept when** a keyboard-only user and a touch user complete checkout, recovery and correction at agreed breakpoints. Test screen readers, zoom, dark mode and long values. Benchmark an agreed large catalog and transaction history, including slow connections. Set performance thresholds from measured target devices.

### 10. Prove release configuration and recovery

**Why.** A local preview and a passing build do not establish a working hosted application. Real service integration, worker replacement, physical printing and restore remain untested.

**Work.** Add checks for disabled demo identity, hardware simulation and simulated payment processing in operational builds. Review deprecated tooling. Exercise clean build, proxy routing, TLS, cache rules, session security, installation, update prompts, rollback and recovery on an approved staging system. Plan a restricted pilot with monitoring and support ownership.

**Accept when** direct SPA links work, API failures return structured JSON, no personalized response enters shared caches, a pending sale survives update and rollback, original and replacement workers do not compete, and restored data reconciles. Test supported printers and scanners before claiming device compatibility. Require explicit release authorization.

## Sequence and deferrals

- **Frontend work that can start after approval** includes regression cases for C1 and H1–H4, scanner and location UX, local document snapshots, archive policy enforcement, safe sync status, typed response validation and mobile fixes against the current mocks. Preserve the existing automated suite.
- **Work that needs Django or a corresponding trusted service** includes active sessions, role and site enforcement, reset delivery, authoritative inventory, replay, final invoice numbering, immutable audit, ledger posting, reporting scope and tested backup restore. Design contracts in parallel with local fixes. Finish the first integrated checkout before expanding the number of endpoints.
- **External work that needs separate decisions** includes real payment providers, biometric devices, cash drawers, scale drivers, production hosting and specialist financial review. Continue using clearly labeled simulation for development. Do not infer verified tender from local success.
- **Pilot decision.** Review all critical and high findings with the architect, operations lead and finance owner. Require evidence for authority, reconciliation, isolation and recovery. Leave unsupported integrations disabled or exclude them explicitly from the pilot. No deployment was attempted during this audit.

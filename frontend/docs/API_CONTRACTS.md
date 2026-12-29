# Proposed Django REST Framework API

All HTTP calls use the configured Axios instance at src/api/client.ts. Paths below are relative to VITE_API_BASE_URL, initially /api/v1. Keep trailing slashes. Send JSON with Accept application/json. Use cookie sessions. The Axios client sends credentials and the X-CSRFToken header from the csrftoken cookie. The initial session request must arrange a CSRF cookie even for an anonymous user. Return an appropriate status with JSON detail for errors. Never cache personalized responses in a service worker or public proxy.

## Session endpoints

|Method and path|Input|Result|
|---|---|---|
|GET auth/session/|Session cookie|User or 401|
|POST auth/login/|email and password|User plus server session cookie|
|POST auth/logout/|Empty object|Invalidate cookie and return ok|
|POST auth/forgot/|email|Generic ok. Only the development mock can also return a reset token|
|POST auth/reset/|email, token and password|Consume reset token and return ok|
|POST auth/change/|old and password with session|Update current password and return ok|

The shared form also passes unused empty fields and a remember preference. A User contains id, name, email, role and optionally the resolved permissions as a string array. Module names grant read access, write:module grants mutations, and override allows price overrides. See src/constants/access.ts. Client permissions govern UI behavior only. Django must independently enforce session expiry, field access, role, action, ownership, terminal and branch scope on every read and write. Never trust client-generated permissions or final financial amounts.

## Workspace and resource endpoints

GET workspace/ returns Data, an object with an integer revision and one array for each resource below. Include empty arrays when a resource is unavailable. The mock shares one revision across the installation. The UI reads this snapshot with TanStack Query. Return trading settings as the first settings record. Scope records before serialization. Large installations should replace full refreshes with versioned pagination or deltas.

POST workspace/ applies a batch of changes atomically and returns the new authorized Data snapshot. The payload contains the last observed revision, an action description for the audit trail, and changes. Each change contains resource, row and an optional remove boolean. Reject stale revision numbers with 409. Validate the complete business operation before writing. In production use domain services to recompute stock, price, tax, payments and balanced journal postings. The generic development mock is not sufficient validation for production.

```json
{
  "revision": 4,
  "action": "Categories updated",
  "changes": [
    {"resource":"categories","row":{"id":"f78c7a3f-04bb-4d08-9a86-2e312c26d435","date":"2026-12-29","name":"Office supplies","kind":"Category"}}
  ]
}
```

The mock also provides GET and POST on each resource collection and GET, PATCH and DELETE on each item path, for example products/ and products/{id}/. Collection queries support search, location, ordering (prefix a field with - for descending), page and page_size. GET collection returns count and results. GET detail returns one row. Resource writes return the refreshed workspace, identical to the batch endpoint. Prefer archiving products where history exists. The mock supports simulate=500 on a resource GET for failure tests.

Rows contain a string id, name and business date (YYYY-MM-DD, Asia/Kolkata). Business fields use strings, including integer paise encoded as base-10 strings. Date-time fields use ISO instants. Numeric line amounts inside the serialized sale lines are integer paise. Type definitions are in src/types/domain.ts, src/features/taxation/calculation.ts, src/features/sales/transactions.ts and src/offline/types.ts.

|Resource|Important row fields|
|---|---|
|products|sku, barcode, category, subcategory, parent, brand, variant, unit, batch, expiry, image, cost, price, wholesale, hsn, gst, min, status|
|categories|kind, parent|
|stock|location, product, qty. Composite id joins location and product with a colon|
|movements|location, product, delta, qty, ref, note, at|
|transfers|location, to, product, qty, status|
|branches, warehouses|city, state, address, gstin, branch for warehouses|
|customers, suppliers|phone, email, address, gstin, pricing and discount for customers|
|purchases|supplier, location, product, qty, price, tax, amount, kind, status, original|
|sales|operator, location, customer, shift, kind, taxMode, region, tax, amount, cost, discount, lines, at, original|
|payments|document, method, customer or supplier, location, amount, shift|
|shifts|operator, location, opened, closed, opening, count, expected, variance, status|
|accounts|kind, bank, reference|
|entries|kind, debit, credit, amount, location|
|employees|email, department, designation, role, phone, device, code, status|
|attendance|employee, location, source, start, end, hours, status|
|devices|location, serial, address, status, last|
|settings|business identity, gstin, image, taxMode, prefix, paper, thermal, suffix, coupon, discount, payment, sync, alerts, per-role permission arrays serialized as JSON|
|audit|actor, at, details|

## Idempotent checkout

POST sync/ accepts id, sale and payments. The Idempotency-Key header, id and sale.id must be the same UUID. Persist the sale, stock effects and payment rows together. Store the result against the UUID so a retry after an interrupted response returns the same acknowledgment without duplicating business effects. Reject reuse of a UUID with different business content. The backend is authoritative for final invoice numbers, stock, taxes and transaction validation. Return an accepted UUID and an authorized workspace containing that sale. The client checks both before removing a queued item. Preserve the client UUID across final numbering.

- 400 indicates validation errors, 401 an expired session and 403 insufficient permission. Responses carry a detail string. The frontend redirects to login on protected API 401 responses.
- 409 indicates a stock, version or transaction conflict. A sale in conflict stays visible for reconciliation and explicit retry.
- Network failures, malformed acknowledgments and server errors retain the queue item. Backoff doubles from four seconds up to five minutes. The operator can retry manually.
- Never interpret payment method selection or a development acknowledgment as real payment verification. Provider integration, final accounting, audit integrity and actual hardware communication belong outside this mock.

## Phase 12 handoff

Use the [OpenAPI draft](../../docs/backend-handoff/API_SPECIFICATION.yaml) and [migration plan](../../docs/backend-handoff/INTEGRATION_PLAN.md) for current contract review. The proposal reserves v2 for staged changes. The v1 MSW calls above remain in use. The following earlier proposal is retained for comparison, including its original route version, response examples and field names.

## Phase 11 compatibility and proposed replacements

**Proposal for review. No approved Django endpoints or backend deployments are included.** The compatibility API above remains active in development. The frontend still uses GET/POST workspace and POST sync. Its newer payload adds installation, terminal, branch, warehouse and shift metadata, immutable sale.snapshot JSON, sku and discount on line records and scoped tender fields. Acknowledgment expects the submitted sale row and original payment rows unchanged, including sequence. A future authoritative allocation must return final IDs and figures alongside the preserved submission and explicitly reconcile differences. Manual cash events currently reside in the shift events JSON. The MSW transaction increments revision and records actor ID. Posted documents, payments and audit records cannot be freely replaced.

### Proposed resource protocol

Paths below are relative to `/api/v1/`. JSON request fields are listed in the input column. IDs are opaque strings, client command IDs are UUIDs, business dates are YYYY-MM-DD with Asia/Kolkata interpretation, instants are UTC ISO 8601 and money fields are signed decimal strings of integer paise with INR currency. Quantities are whole units under current product policy. Proposed detail objects always include id and version. Use nested JSON objects for lines and snapshots in new APIs. Preserve a compatibility adapter for legacy string rows.

- **Directory convention** — for each listed collection with GET/POST, GET on the collection returns a permission-filtered Page of the stated output. POST creates from the listed fields and returns 201 with the saved detail. GET or PATCH `collection/{id}/` reads or changes allowed fields and returns 200 with that detail. PATCH requires If-Match with the server version. Do not use generic updates to post financial operations. Keep historical identities.
- **Page** is `{count,next,previous,results:[Detail]}`. Allow page starting at 1 and page_size from 1 to 100, default 25. Search only designated name, SKU and reference values. Support location, branch, warehouse, status, from and to where relevant. Ordering uses an allowed field or a leading minus plus a stable ID tie-breaker. Invalid filters return 400. Scope before counting, ordering, exporting or returning relationships.
- **Commands** require an authenticated active operator with the named grants and site membership. Mutating business commands require Idempotency-Key equal to commandId in the body. Include expectedVersion, installation, terminal and site where applicable. Same actor scope, key and content returns the original outcome. Changed content with the same UUID is 409. Create operations should use the same convention. Authenticate before replaying results. Rate-limit login and recovery separately.
- **Outcome** is `{commandId,status,version,records,serverTime,auditId}` after a durable commit. Include canonical balances and document/payment links indicated below. A 202 task receipt is not a posting acknowledgment. Poll its job ID or fetch the final command result before removing pending work.
- **Errors** are `{code,detail,fields,requestId,retryable}` with arrays of strings keyed by field path, e.g. lines.0.qty. Use 400 for malformed fields, 401 for expired identity, 403 for permission or CSRF denial, 404 for unavailable resources, 409 for stale versions, replay mismatch or stock conflicts and 429 with Retry-After for throttling. Conflict adds `{currentVersion,conflictType,affectedIds}` scoped to the requester. Never overwrite a newer record automatically. Retain unsent payloads on 5xx, network and malformed responses.

### Proposed methods, payloads and permissions

|Area and method / path|Input beyond common fields|Output|Required access and transaction boundary|
|---|---|---|---|
|GET auth/session/|Cookie, including anonymous bootstrap|User with resolved permissions, sites, installation, expiry and CSRF cookie|Anonymous bootstrap or active session. No public caching|
|POST auth/login/, auth/logout/|Email and password for login, empty for logout|User or ok, rotated or invalidated session|Validated identity, CSRF and revocation|
|POST auth/forgot/, auth/reset/, auth/change/|Email, or reset token and new password, or current and new password|Generic ok|Single-use ticket or authenticated user. No token in response|
|GET/POST users/|Employee ID, email, status, site IDs|Membership without credentials|User administration. Provision or suspend with audit|
|GET roles/, GET permissions/, POST roles/{id}/grants/|Allowed grant list, scope and version|Resolved role, grants, impacted membership version|Explicit role delegation. Validate privilege ceilings and revoke stale access|
|GET/POST products/|SKU, exact string barcode, name, unit, parent, variant, cost, prices, HSN, rate, threshold|Product|Product read/write. Enforce uniqueness and valid relations|
|GET/POST categories/|Name, kind, parent|Category|Category read/write and parent integrity|
|POST products/{id}/archive/|Reason, expectedVersion|Product status|Product write. Lock related balances and check reservations and zero stock|
|GET inventory/balances/, inventory/movements/|Site, SKU, dates, cursor|Page of quantity, cost, delta, reference and version|Inventory read with site scope|
|POST inventory/adjustments/|Product, counted or signed quantity, reason|Outcome plus balance and movement|Inventory write. Lock balance and record adjustment and audit|
|POST inventory/transfers/, inventory/transfers/{id}/approve/|From, to, product, quantity or transfer version|Request or Outcome with both balances|Site authority and approval policy. Pair movements atomically|
|GET/POST warehouses/|Parent branch, name, address, registration|Warehouse|Warehouse read/write and authorized branch|
|GET/POST branches/|Name, city, state, address, GSTIN|Branch|Branch read/write and administrative scope|
|GET/POST purchases/|Supplier, reference, lines with quantity, cost and GST, receiving site|Order and line versions|Purchasing read/write. No stock change for an order|
|POST purchases/{id}/receive/, purchases/{id}/return/|Order lines, quantities, reason, reference|Outcome, purchase invoice, stock and payable|Purchasing write. Validate remaining quantities and post together|
|GET/POST suppliers/|Name, contacts, GSTIN, terms|Supplier|Supplier read/write. Separately authorize balance fields|
|GET/POST customers/|Name, billing contact, GSTIN, pricing and discount|Customer|Customer read/write and disclosure restrictions|
|POST pos/checkout/|Cart ID, shift, location, customer, lines, tax mode, coupon, override intent and tenders|Outcome with immutable invoice, payments, stock and journal references|Billing and applicable POS/override grants. Reprice, validate, allocate and post together|
|GET shifts/, POST shifts/open/|Terminal, site, opening cash|Shift and expected cash|POS grants, operator and terminal binding|
|POST shifts/{id}/movements/, shifts/{id}/close/|Event kind, amount and reason or counted cash and version|Outcome with expected, counted, variance and result|Open drawer authority. Lock shift and include all posted cash events|
|GET payments/, POST payments/collect/, payments/disburse/|Document, amount, method, shift or explicit outside-drawer destination|Payment, balance and drawer movement|Billing or purchasing authority. Prevent overpayment and duplicate ledger effects|
|GET invoices/, GET invoices/{id}/, POST invoices/issue/|Filters, ID or draft with tax and line facts|Immutable issue snapshot, provisional link and final number|Billing read/write. Allocate once and preserve original facts|
|GET returns/, POST returns/|Original document, line quantities, reason, disposition and proposed allocations|Outcome with credit record, tender reversals and balances|Returns authority. Lock original, enforce cumulative quantity and refund bounds|
|GET gst/summary/, POST gst/preview/|Period, region or draft tax lines and pricing mode|Breakdown by rate, CGST, SGST, IGST and warnings|Tax scope. Preview never posts or files|
|GET accounting/accounts/, accounting/ledger/, accounting/trial-balance/|Site, account, period|Scoped balances and Page of entries|Accounting read. Consistent cutoff|
|POST accounting/journals/|Date, reason, balanced debit/credit lines, references|Outcome and journal|Accounting write. Balance and lock open period before posting|
|GET/POST employees/|Contact, department, designation, device mapping|Staff record|Staff authority. Role assignment separate|
|GET attendance/, POST attendance/events/|Employee, event ID, device, timestamp, source|Workday and event status|Attendance write or scoped self-service. Deduplicate and validate schedule|
|GET/POST attendance/devices/|Serial, site, display name|Device identity and last verified status|Device management. No biometric templates in browser|
|GET reports/{kind}/|Period, authorized sites, as-of, pagination|Scoped result and control totals|Report and underlying domain grants, consistent snapshot|
|GET audit/, GET notifications/, POST notifications/{id}/read/|Actor/date filters or notification ID|Page or read state|Audit administration or addressed recipient only. No client audit edits|
|POST sync/, GET sync/{commandId}/|Original UUID, command, ownership, created time and frozen content or lookup only|Outcome plus accepted UUID, submission echo and canonical document|Original operator or authorized recovery procedure. Same posting service and deduplication scope as online commands|

Provider verification, handover authority, final GST numbering, partial-return allocation, valuation policy changes and period close need decisions before implementation. See [integration sequence](phase-11/BACKEND_INTEGRATION_READINESS.md).

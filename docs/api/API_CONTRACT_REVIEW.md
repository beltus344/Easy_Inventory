# Contract review and changes for approval

The [operation register](API_DATABASE_MAPPING.md) covers the unchanged [OpenAPI 3.0.3 proposal](../backend-handoff/API_SPECIFICATION.yaml). There are 10 v1 paths with 9 MSW client and 5 fixture operations, plus 60 v2 paths with 81 proposed operations. The [client paths](../../frontend/src/api/endpoints.ts) point to auth, workspace and sync. There is no live DRF endpoint. This document proposes additions before a revised contract is published. Do not point the current client at v2.

## Review of all compatibility samples

The [validator](../../frontend/scripts/check-contract.mjs) loads live frontend constructors and validates sample shapes against dereferenced schemas with Ajv strict and format validation disabled. Each pair below is one request then one response. No HTTP service or persistence is involved.

|Sample|What passes|What still needs proof|
|---|---|---|
|1, 2, 3|Session User for Super Admin, Business Owner and Business Admin|Distinct delegation, owner protection and installation scope|
|4, 5, 6|Manager, Accountant and Inventory Manager session users|Location filters, salary and cost restrictions|
|7, 8|Cashier and Employee session users|Refund limits, self-only data and cross-user denial|
|9–10|LoginInput and first User|Real password checks, rotation, CSRF and removal of extra fields|
|11–12|Empty LogoutInput and Ok|Server revocation with pending queue|
|13–14|ForgotInput and generic success|Prevent account disclosure and demo reset-token exposure|
|15–16|ResetInput and Ok|Blank token passes shape, must fail authentication|
|17–18|ChangeInput and Ok|Blank old credential passes shape, require reauthentication|
|19|GET seed Workspace, required collection list agrees with 20 frontend resources|Authorized subset, missing fields and pagination|
|20–21|Batch with the current product row and a Workspace with revision incremented|No actual edit is exercised. Test lost update, stale revision and independent edits.|
|22–23|Generated single-product split Cash + UPI checkout, ₹2.45 specified portion, required IK declaration and matching accepted ID with workspace rows|No replay, stock, provider or server validation. Exercise changed payload, missing echo and timeout.|

## Inconsistencies to resolve

1. DOCX section 21 uses /api/v1/auth/me/ and refresh. Keep session bootstrap, remove refresh-token assumptions and document 401 vs 403. Separate login, forgot, reset and change bodies. Remove the demo token response. Specify how to obtain CSRF before login. User.role and Membership.role are singular. Publish role IDs, explicit action grants, branch and warehouse IDs and authorization epoch, with a temporary primary-role projection. Grants mixes role permissions with user locations. Separate these. Installation.owner lacks a secure credential ceremony.
2. A generic workspace write can replace stale arrays, expose unrelated records and force revision conflicts across unrelated branches. Generic DELETE can bypass issue immutability. Retire all five fixture operations. Never expose generic production writes. List parameters are too broad for every resource. Define permitted filters per resource. Require exactly one pagination mode, stable ordered pages and response ETags. Current PATCH composes full creation DTOs with Command. Specify sparse update schemas with explicit null/clear semantics or use PUT. Return 412 on failed If-Match and 409 on business conflicts.
3. Product requires cost, unsafe for a cashier projection. Separate saleable SKU from catalog family, unit, price schedule, lot, serial and brand. Clarify category kind versus parent and validate ancestry. Location IDs in string rows must resolve to site, branch and warehouse unambiguously. Replace integer-only Line, Purchase, Adjustment, Transfer and Return quantities with versioned exact quantity/unit objects when fractional. Require scale, maximum, currency, explicit base conversion and rounding for quantities, paise and percentage strings. Reject unsupported extra fields.
4. Approval and receipt cannot stand in for a supplier bill. Return appears at two URLs. Restrict returns POST to customer returns and purchases/{id}/return to supplier returns with explicit invoice and received line links. Require full remaining quantities until policy is approved. Never trust proposedAllocations. Transfer and adjustment bodies need bucket dimensions, line arrays and per-row expected versions.
5. POS checkout and invoices/issue both take Checkout. Make checkout the sole POS posting, reuse the same service and cart uniqueness for direct sales, and split estimates and linked corrections into purpose-specific schemas. A credit note without original and reason is unsafe. Distinguish credit, settlement, invoice conversion, optional shift and drawer policy. Include immutable snapshot, receipt IDs, per-line tax, balances, prices and print versions in authorized detail results.
6. v1 Acknowledgment embeds Workspace. v2 SyncCommand duplicates checkout and frozen rows, mixing id with commandId. Require equal identities, scope, prices, quantities and tenders. Validate typed frozen lines, ban fabricated conversions, return exact echo plus per-effect IDs and feed positions. The scalar Outcome.balance cannot represent a stock delta set. Preserve the original outcome on retry. Sync status also needs explicit conflict/unknown responses. [Wire example and recovery](../architecture/OFFLINE_SYNC_DESIGN.md).
7. Attendance has eventId and source but lacks explicit punch direction and correction identity. Payment tender has no verified status. The proposed Tender includes Bank while [offline recovery](../../frontend/src/offline/recovery.ts) accepts only Cash, UPI and Card and at most two initial tenders. Preserve that subset until recovery and new clients agree. Reports need scoped typed totals by kind. Require error code and request ID on all failures. Extend conflict codes for shift closure, tender uncertainty, allocation caps, recovery review and cursor expiry.

## Proposed contract additions

Relative to /api/v2/. These are **design deltas**, outside the 95-operation count. Braces indicate IDs or an explicitly listed action. Use the scopes in the [register](API_DATABASE_MAPPING.md), session and CSRF for browser writes, bounded authorized GETs and version checks on mutable targets. Every business POST/PATCH uses IK and the [durable command protocol](../database/CONCURRENCY_CONTROL.md). Outcome includes commandId, resourceId, version, postedAt, status and auditId. Jobs return 202 with jobId and status URL. A job response never acknowledges a sale. Auth and proof challenges use short-lived single-use nonces and throttling instead of reusable business keys.

|Method and relative path|Input → output|Action and limits|
|---|---|---|
|GET auth/csrf/, GET auth/session/, POST auth/{login,logout,forgot,reset,change}/|No-store bootstrap → masked token, explicit credential DTO → filtered identity or generic success|Public CSRF/login/forgot/reset, self for other actions. Retain protected v1 compatibility during transition.|
|GET installation/status/, POST installation/claim/|Restricted setup proof → initializing/ready or owner session|Local bootstrap authority only. No anonymous signup.|
|PATCH users/{id}/access/, POST sessions/{id}/revoke/|Roles, branch and warehouse IDs, epoch/reason → new epoch|I with delegation ceiling, audit and immediate invalidation|
|POST terminals/{enroll,grant,revoke}/|Pairing proof, generation, requested scope → terminal ID, expiry and rights or revocation|Device admin B/W, own scoped grant T|
|GET catalog/bootstrap/, GET sync/pull/, POST sync/cursors/|Scope, position, page limit → snapshot token, changes, tombstones and next cursor. Cursor confirmation → durable position|T read or confirm only own scope|
|GET sync/conflicts/, POST sync/{id}/review/|Status, evidence, disposition and optional successor ID → review receipt|Recovery permission T or supervised W, no silent deletion|
|GET/POST catalog/{brands,units,conversions,barcodes,prices,lots,serials}/|SKU, scope, exact factors or identity, effective window → typed page or Outcome|G/W catalog manager. Price and cost grants separate.|
|POST inventory/counts/, POST inventory/counts/{id}/{observe,reconcile,cancel}/|Scope, bucket versions, counts and reason → count or variance Outcome|W count and independent approval rights|
|POST inventory/transfers/{id}/{reject,cancel}/|Version and reason → decision|Both sites, requester cancellation or independent rejection|
|GET purchases/{id}/, POST purchases/{id}/{submit,reject,cancel}/|ID, version, reason → ordered/received/billed detail or Outcome|W separate buying and approval rights|
|POST supplier-invoices/, GET supplier-invoices/{id}/|Supplier reference, date, receipt-line allocations, tax and totals → Outcome or frozen bill|W payable posting with duplicate check|
|GET parties/{id}/statement/, PATCH customers/{id}/terms/|Side, cutoff dates or price list and credit version → open items or Outcome|Scope all lines. Private terms require credit authority.|
|POST carts/{hold,resume,cancel}/, POST invoices/{id}/{convert,correct,void}/|Cart or source, version, reason, action-specific evidence → Outcome|T owner or authorized W billing supervisor|
|POST payments/{id}/verify/, POST returns/{id}/refund/|Trusted evidence reference or original tender IDs, amount, reason → verification state or posted Outcome|W reconciliation/refund. Provider events require separate authenticated ingress and unique event identity.|
|GET payments/{id}/status/, GET shifts/{id}/summary/|ID and scope → verified state or drawer reconciliation|W payment reader or T owner/supervisor|
|POST accounting/{accounts,periods}/, POST accounting/{periods,journals}/{id}/{action}/|Chart/interval or version and reason → Outcome|I finance, allow period close/reopen or journal reverse only|
|POST tax/{registrations,policies,rates}/, POST billing/series/|Registration, effective interval and approved rules or year/scope → versioned Outcome|I tax or numbering admin|
|POST attendance/{mappings,shifts,corrections}/|Device employee interval, planned times or original event/reason → Outcome|B/W HR or device admin, separate correction grant|
|GET/PATCH devices/{id}/config/, PATCH notifications/preferences/|Paired capabilities, purpose and version or channel → safe settings|W hardware manager or U. No private bridge credentials.|
|POST imports/preview/, POST imports/{id}/confirm/, POST exports/, POST invoices/{id}/pdf/, GET jobs/{id}/|File digest, mapping, preview revision or scoped report/snapshot → job and private result reference|Separate import, export and reprint grants at execution and download|
|GET reports/dashboard/, GET reports/sales/|Scope and dates → authorized metrics with cutoff and missing-data flags|D source grants. Sales can specialize existing reports/{kind}/ without duplicate dispatch.|

Use explicit 400 field errors, 401 expired session, 403 permission/CSRF failure, 404 inaccessible resource, 409 business conflict, 410 expired feed, 412 ETag failure, 429 throttling with Retry-After and retryable 503. For example `{"code":"invalid_quantity","detail":"Use whole pieces.","fields":{"lines.0.quantity":["Expected an integer"]},"requestId":"req-42"}`. Provide a unique trace without disclosing another site's quantities.

## Cutover

Freeze v1 fixtures and the 23 shape tests. Agree changes and regenerate the reviewed OpenAPI and TypeScript types before each vertical slice. Add positive, denial, duplicate and stale-contract tests. Keep central Axios and TanStack Query adapters. Establish identity and scope first, compare authorized resource reads with a synthetic legacy projection, then switch one aggregate's reads and writes together behind a capability flag. Start with catalog, then stock, purchasing, billing and checkout. A single owner writes each aggregate. Do not dual-post. Drain or reconcile old queues through an explicit adapter before disabling v1. Roll back by stopping new commands and retaining the durable status path, never by enabling mock persistence on live data.

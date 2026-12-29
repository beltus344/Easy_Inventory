# Integration plan for one self-hosted installation

**Proposal only.** The [modular monolith](README.md) remains a future Python and Django application. DRF exposes HTTP, PostgreSQL owns committed truth, Redis supports bounded cache or broker duties and Celery handles repeatable work after commit. No server or database has been initialized. Local frontend development continues with MSW and IndexedDB.

## What the browser calls today

The current [Axios client](../../frontend/src/api/client.ts) uses the public `/api/v1` base, cookies, a 10-second timeout and `X-CSRFToken` from `csrftoken`. Maintain trailing slashes, no-store private responses and session bootstrap with CSRF cookie. [Paths](../../frontend/src/api/endpoints.ts) and [request descriptions](../../frontend/docs/API_CONTRACTS.md) are the compatibility reference.

|Surface|Operations and consumers|Contract|
|---|---|---|
|Session|GET `auth/session/` from App. POST `auth/login/`, `auth/forgot/`, `auth/reset/` and `auth/change/` from Auth. POST `auth/logout/` from the layout.|Resolved User or ok. Accept shared form fields. Omit all credential values from logs. Only the development mock returns a recovery token.|
|Workspace|GET and POST `workspace/` in useData|Authorized Workspace. Post Batch with revision, action and changed rows. Each result contains all visible collections.|
|Outbox|POST `sync/` in offline/sync/send|SyncRequest and Acknowledgment. See [replay rules](OFFLINE_SYNC_PROTOCOL.md).|
|Mock fixtures|GET and POST `{resource}/`, GET, PATCH and DELETE `{resource}/{id}/`|The MSW handlers expose resource experiments. Generic mutation is unsuitable for authoritative money, audit or inventory posting.|

The [OpenAPI 3.0.3 proposal](API_SPECIFICATION.yaml) uses server prefix `/api`. `x-status` distinguishes 9 MSW client operations, 5 fixture operations and 81 proposed operations. The 70 paths and 95 operations include private installation, grants, directories, inventory, purchasing, shifts, POS, payments, billing, GST preview, journals, people, devices, reporting, audit, notifications and sync. See the [route and type inventory](DOMAIN_MODELS.md). Keep v1 session compatibility initially. v2 is a review proposal and cannot be enabled by editing the existing Vite base. Introduce a version-aware adapter only after approval.

## Why change the boundary

The client posts changed rows at one global revision and receives an entire authorized workspace. An unrelated write can invalidate every open form. A form kept across a query refresh can resubmit old fields with a fresh revision. The mock resource path uses the latest revision and has no caller version guard. A late broad response may displace fresher state. A cross-tab notification only prompts a refresh. It cannot serialize independent devices. Full arrays also amplify payload size, repeated validation, rerendering, cache writes and visibility risks. A timed-out generic batch cannot safely be resubmitted as a fresh operation.

## Staged migration and rollback

1. Review financial rules, grants, retention and the API proposal. Freeze example shapes for success, denied fields, conflict, duplicate receipt, offline replay and malformed responses. Require server-side field and site scoping, session expiry, CSRF, rate limits and an installation lock.
2. Add a typed resource adapter behind current hooks. Start with read-only directories, stable sorting and exact barcode lookup. Query keys include authorized scope, filters and version. Compare totals against v1 and cancel stale requests on identity change. Keep opt-in cutover reversible.
3. Version directory writes and capture a form's original entity tag. PATCH with `If-Match`. At a conflict, retain edits and present the current version for explicit reconciliation. Never merge financial fields automatically.
4. Cut over one complete posting path at a time. Use the [atomic rules](TRANSACTION_RULES.md) for purchase receiving, checkout, payment, reversal and shift close. One writer per operation. Shadow reads are appropriate, dual posting is unsafe. Audit every effect and preserve legacy references.
5. Rehearse v1 queue drain, replay on two terminals, unknown commit outcome and rollback before enabling v2 sync. Roll back readers and feature routing only to a compatible version. Retain command outcomes and pending records. Authorize exports independently and scope Celery jobs again at execution.
6. Use [Coolify guidance](../architecture/DEPLOYMENT.md) only after separate deployment approval. Test TLS, cookies, proxy routing, restoration, health checks and worker updates in staging.

## Versioned conventions

- Lists return `count`, `results` and optional next/previous links or next cursor. Use page from 1, page_size up to 100 (default 25), or cursor. Do not mix modes. Search declared names, SKUs and references. Scope before counting. Allow only documented location, branch, warehouse, status, inclusive from/to dates and resource-specific fields. Sort allowlisted fields with a leading minus for descending and a stable ID tie-break.
- Proposed writes carry a UUID key and matching `commandId`. Sync uses `id`. A read-only tax preview has no posting key. Bind scope to the validated session. Compare entity versions at commit. Directory creation returns 201 and an Outcome with ID and version. Use the detail route where available. Business commands return 200 after commit. Carry amounts as signed paise strings, base units as integers and UTC timestamps separately from business dates.
- Errors include safe `detail`, stable `code`, `requestId` and field arrays where applicable. 400 invalid field, 401 expired, 403 forbidden or CSRF, 404 unavailable, 409 conflict, 429 throttle with Retry-After, 5xx unknown outcome. The v2 Conflict example below is illustrative.

```json
{"detail":"Price changed since selection.","code":"price_changed","requestId":"example-17","resourceId":"p0","currentVersion":12,"retryable":false}
```

- Emit authorized audit events with immutable request and command identity, actor, role version, terminal, site, UTC and business date, operation, reason, related IDs, outcome and a minimized before/after diff. Redact secrets and personal data. Record denied sensitive actions and reprints. Keep operational logs separate.
- [Hardware bridge](../architecture/HARDWARE_BRIDGE.md) requests require operation, device, terminal, request ID, authorization, expiry and allowlisted payload. Return the same request ID, device, time and queued/completed/failed/unknown state. A spool acknowledgment cannot prove paper output. Never automatically repeat an ambiguous drawer pulse.

## Contract verification

Run from `frontend/` with a temporary validation toolchain, independent of the app dependency tree.

```sh
validator_dir="$(mktemp -d)"
npm install --prefix "$validator_dir" --ignore-scripts --no-fund --no-audit @apidevtools/swagger-parser@12.1.0 ajv@8.21.0
node scripts/check-contract.mjs "$validator_dir"
```

[The validation script](../../frontend/scripts/check-contract.mjs) parses and resolves the OpenAPI document, checks actual path constants, matches the workspace collections and required sync header, and validates 23 representative v1 payloads using the frontend seed, session and split checkout builders. Ajv format checking is disabled for the shape comparison. Zod covers selected formats at runtime. This does not test a live server, every possible payload, response authorization or transaction durability. See the [OpenAPI specification](https://spec.openapis.org/oas/v3.0.3.html).

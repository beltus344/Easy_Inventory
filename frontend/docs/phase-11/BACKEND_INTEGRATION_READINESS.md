# Backend integration readiness

**Design proposal only.** No Django application, migration, PostgreSQL instance, Redis connection, Celery job or deployment was created. See [API contracts](../API_CONTRACTS.md) for the proposed method, request, response, error and permission matrix.

## Present behavior and migration hazards

The app authenticates via cookie-aware Axios with a development MSW substitute. Query data is keyed by operator. A single workspace revision governs all arrays. The client derives affected rows and sends complete changed rows to the mock, which returns the full authorized snapshot. This keeps demos coherent. It makes unrelated edits collide, can overwrite fields when reusing stale forms, repeats heavy image data and makes global counts sensitive to grant-dependent filtering. Earlier responses can arrive after later commands. The compatibility client now checks identity, basic response shapes, revision order and acknowledgment content. Generic rows still lack full domain validation. MSW is a test harness and cannot enforce tenancy or authorization.

## Suggested sequence

1. Agree on versioned schemas and session bootstrap. Use a same-origin API with CSRF, authenticated operator and terminal membership, per-object scopes, per-action grants, and server-only credentials. Test anonymous login, revoked access and tenant boundaries before real data.
2. Add a service adapter per resource behind existing hooks. Start with read-only catalog and location queries. Use server-side filtering, bounded pages, detail versions, explicit tombstones and incremental refresh. Include installation and scope in future query keys. Compare responses with fixtures. Avoid dual writes.
3. Introduce version-checked master data mutations and domain errors. Preserve drafts on conflict, show the affected fields and request review. Retire generic workspace mutation permissions by domain.
4. Prioritize shifts, payments, receipt issuance, checkout and return commands. Django should load authorized rows, validate prices and tax, lock stock and drawers, allocate invoice references, post journal effects and record an audit event together. Store the idempotency outcome in PostgreSQL in the same transaction. A repeated UUID with different content must conflict.
5. Reconcile provisional documents and accepted submissions before enabling server replay. Preserve original UUIDs and issue facts. Use Redis only for transient coordination or caching where warranted. Dispatch Celery jobs after database commit for reports, notifications and other side effects. A broker or cache acknowledgment never establishes settlement.
6. Move reports and recovery to authoritative, scoped services. Test last-item contention, stale prices, interrupted responses, two terminals, account switching, restoring a prior version and an offline queue surviving client upgrades. Cut over one workflow at a time with explicit rollback compatibility.

## Release gates

An integrated staging environment needs verified session expiry, roles, branch separation, idempotency, stock and drawer reconciliation, reliable recovery, trusted HTTPS and proxy behavior, PWA upgrades and physical device acceptance. Keep simulated tender and hardware separate from approved live operations. Accounting definitions, tax rules, numbering, refunds and operator handover policy require business approval.

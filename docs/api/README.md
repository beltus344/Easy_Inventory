# API transition guide

The [frontend contract reference](../../frontend/docs/API_CONTRACTS.md) contains the compatibility payloads and proposed resource and command tables. Keep endpoint definitions there until an agreed server specification supersedes them. There is no running Django API in this repository.

The Phase 12 [OpenAPI proposal](../backend-handoff/API_SPECIFICATION.yaml) and [integration plan](../backend-handoff/INTEGRATION_PLAN.md) separate the current v1 interface from suggested v2 resources. Versioning is proposed and requires agreement.

The [Phase 13 operation map](API_DATABASE_MAPPING.md) traces every existing proposal to a service boundary. The [contract review](API_CONTRACT_REVIEW.md) records gaps and proposed changes separately from the historical YAML. See the [offline exchange](../architecture/OFFLINE_SYNC_DESIGN.md) before changing the acknowledgment adapter.

## What the client uses today

The [Axios client](../../frontend/src/api/client.ts) uses the public API base, credentials and CSRF header handling. [Endpoint constants](../../frontend/src/api/endpoints.ts) define authentication, workspace and synchronization paths. The default base is `/api/v1`. Development [MSW handlers](../../frontend/src/mocks/handlers/data.ts) provide the workspace and replay behavior.

|Current boundary|Integration requirement|
|---|---|
|Session and authentication|Resolve identity and grants server-side. Test anonymous, expired and revoked access, CSRF and the [permission matrix](../../frontend/docs/PERMISSION_MATRIX.md).|
|Workspace reads and changes|Return scoped collections and a monotonic revision while the compatibility client is present. Reject stale changes. Whole-workspace responses and a global revision limit scale and concurrent editing.|
|Offline sync|Preserve `Idempotency-Key` and the original UUID. The [sender](../../frontend/src/offline/sync/send.ts) requires matching installation and issued sale and tender content before it removes pending work. A queued background job is insufficient.|

## Proposed adoption sequence

1. Agree on authentication, error envelopes, scope, versioning and pagination with DRF. Write contract tests against anonymized fixtures.
2. Start with scoped, filtered read endpoints for locations and products. Add typed adapters at the API boundary. Migrate one workflow at a time and preserve mock development.
3. Introduce explicit business commands for shift, sale, payment, return and stock mutation. Use the [database transaction boundary](../database/README.md) for online and replayed commands. Avoid issuing the same business change through two APIs.
4. Return final numbers separately from preserved provisional content. Reconcile both before retiring the compatibility response. Verify replay after a lost response, a conflicting UUID, stale scope and prior-version clients.

See the detailed [integration assessment](../../frontend/docs/phase-11/BACKEND_INTEGRATION_READINESS.md) for the scope of future tests. These proposals grant no production authority to the browser.

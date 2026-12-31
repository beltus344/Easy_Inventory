# Offline synchronization contract

## Phase 14.6 offline cash pilot

Use the local connected session, CSRF cookie and matching UUID in `commandId` and `Idempotency-Key` on each write. The [public contract](API_SPECIFICATION.yaml) marks the implemented pilot with `django-14.6`. Paths below are relative to `/api/v2/`. Never forward MSW envelopes, login material or a workspace.

|Operation|What the client must verify|
|---|---|
|GET `offline/stock/` and POST `offline/issue/`|An independent supervisor searches by shift and SKU. Submit the shift, branch/site/terminal context, reason and up to 100 distinct balances with exact base quantities and current versions. The code is available only during unpaired issuance.|
|POST `offline/enroll/`|The original cashier proves possession of the code bound to a fresh device UUID and grant. Persist the scoped key before submitting. Repeat the same enrollment command on an uncertain response. Import the returned feed key for verification only.|
|GET `offline/status/`|Check shift ownership and state before using a profile. Reviewers see allocations, unresolved lines, command outcomes, manifest and recent review reasons. No pairing secret appears here.|
|GET `offline/catalog/`|Supply shift, device proof header and optional cursor. Verify the signature over the exact UTF-8 evidence string and the installation, operator, device, shift and terminal scope. Check the item digest before advancing the cursor. A matching cursor omits the frozen items and still returns invalidations, accepted fingerprints, server time and limits. Retry an interrupted snapshot from the last committed cursor.|
|POST `sync/`|Submit one signed version 1 cash sale with its original sequence, grant, context, tender UUID and frozen product lines. Use the same UUID for the submission, checkout, cart and sale. The fingerprint is SHA-256 over compact sorted-key UTF-8 JSON excluding proof. Quantities and money are decimal strings.|
|GET `sync/{commandId}/`|After an uncertain reply look up the original outcome first. On 404 retry only the identical signed sale. Match saved status, grant, sequence, command ID, sale ID, fingerprint and amount. Keep the audit ID and posting time. Use the existing `pos/resolve/` command to acknowledge the drawer attempt.|
|POST `offline/recovery/`|Verify operator access, enrollment proof over ordered fingerprints and the server's accepted prefix before restoring the original local journal. No sale posts from this check.|
|POST `offline/seal/` and `offline/review/`|Submit ordered fingerprints and exact retained cash with device proof. An unpaired revoked grant requires zero evidence. A separate reviewer uses the current grant version and a reason to investigate, revoke or release. Release requires a matching sealed manifest without conflicts.|

Process in sequence and stop at the first unresolved entry. Foreground work runs on the POS screen, on reconnect, at 12-second checks or on demand, with a ten-entry batch limit and a per-grant browser lock. Reclaim interrupted synchronization through outcome lookup. Network failures, HTTP 408, 429 and 5xx use exponential delay with jitter capped at five minutes. A 409 or 412 requires investigation. Stop on permanent rejection. Reauthenticate and verify the original context for access failures. Neither a successful catalog refresh nor a supervisor note acknowledges cash.

Retain original submissions, fingerprints, terminal commands, outcomes and audit indefinitely for this pilot. There is no TTL or automatic cleanup. Any archival policy must preserve replay checks for delayed submissions and obtain prior approval. See [transaction boundaries](TRANSACTION_RULES.md#offline-posting) and [browser recovery](../../frontend/docs/DATA_RECOVERY.md).

## Connected checkout recovery

Phase 14.5B uses the session and the original operator's active branch, site, terminal and shift. All three writes use matching `commandId` and `Idempotency-Key` values, CSRF and a separate UUID per operation. See the [contract](API_SPECIFICATION.yaml).

1. Send the full checkout input with `payloadVersion: 1` to `POST /api/v2/pos/prepare/`. The server records the cart UUID and a command with a canonical input hash. It returns the checkout UUID as `resourceId`. Preparation moves no cash or stock.
2. Use that checkout UUID for `POST /api/v2/pos/checkout/` with identical input and original tender UUIDs. The sale ID equals the cart ID. Repeat the exact command only. A mismatched payload conflicts. Legacy unversioned checkouts still work and saved sales now require acknowledgment.
3. After interruption use `GET /api/v2/shifts/?own=true&state=active` and `GET /api/v2/commands/{checkoutId}/`. Match the command ID, operation, saved status and cart against the receipt ID. A stored conflict is final. Sign back in as the original operator if necessary. A missing response or a network error gives no permission to take payment again.
4. Call `POST /api/v2/pos/resolve/` with shift, context, checkoutId, cartId and outcome. A matching success is acknowledged automatically. On reload the operator reviews the outcome. Only an explicit cancellation after a missing result submits `absent`. The same operator and drawer locks serialize cancellation with checkout. If checkout won, refresh and review the result. If cancellation won, delayed submission cannot post. An unresolved attempt prevents close. A cashier must separately check any external manual payment.

Connected checkout requires a network. It stores no tender payload in browser storage and never imports the mock queue. Existing mock records use the original unversioned v1 envelope and Dexie schema version 2. The supervised pilot uses separate v3 stores and the contract above. A database schema version alone cannot identify a payload format.

See the [field and identity map](../architecture/OFFLINE_SYNC_DESIGN.md#phase-145b-compatibility-map) for the exact differences between connected commands and historical records.

## Existing compatibility path

The following v1 flow is exclusive to development mocks.

1. [Local checkout](../../frontend/src/offline/repositories/sales.ts) projects reservations over the last workspace and checks availability. A single Dexie transaction covers stock, sequence, sale, payments, queue and matching cart. Preserve the UUID, local reference, terminal, operator, installation, branch, warehouse, shift, lines and issue snapshot. Keep held carts separate.
2. Dispatch from the original installation, terminal and signed-in operator. A warehouse retains its own selling site and parent branch across selector changes. Other operators see reserved stock without inheriting the sale. Block overlapping stock edits, settlement, return, archive and shift close until reconciled.
3. [Claim](../../frontend/src/offline/sync/dispatch.ts) in a read/write transaction. Set `syncing`, increment attempts and issue a unique lease for 45 seconds. Reject concurrent claims. Reclaim expired work after interruption. A stale lease cannot complete a newer claim.
4. POST `/api/v1/sync/` with `Idempotency-Key` equal to the immutable UUID and `SyncRequest` in the [OpenAPI file](API_SPECIFICATION.yaml). The session supplies the operator. The development handler compares the existing sale first, then checks new sale pricing and stock. Acknowledgment contains `accepted` and a scoped `workspace`.
5. [Verify](../../frontend/src/offline/sync/send.ts) accepted ID, installation, complete original sale fields, matching original payment IDs and values, snapshot tenders and live session. Later collections do not change the issue tenders. Refresh the catalog, then delete the queue record and write its acknowledgment log atomically under the current lease. Keep a mismatched or missing acknowledgment pending. Workspace responses must never silently replace newer query data.
6. Network, 408, 429 and 5xx failures stay retryable with exponential delay capped at five minutes. Other 4xx enter review. A 409 enters conflict. Reauthenticate for session loss. Preserve original facts and reservations. Manual retry requires original scope. Never reprice or reassign an issued sale on a client.

## Proposed service guarantees

Historical Phase 13 alternatives follow. The pilot uses the signed sale and fingerprint acknowledgment above. The full echo and successor workflows below remain proposals.

- Use a durable uniqueness scope covering installation and command UUID, shared by online checkout, recovery and synchronization. Authenticate and verify actor, site and terminal before replay. Compare canonical business input including the frozen issue facts. Exclude mutable lease, retry and trace data. Same identity and content returns the first durable outcome. Different content with the same key must return a conflict. Handle simultaneous first attempts under that same guarantee.
- Commit command record, posting effects and audit together. Lost connection after commit should be resolved by replay or authorized `GET /api/v2/sync/{commandId}/`. The proposed v2 request carries the original envelope and typed checkout. The submitted ID, frozen sale UUID, cart ID and key must agree. Reject inconsistent typed and frozen values.
- v2 returns `accepted`, exact `echo` and a distinct canonical `outcome`. Reconcile authoritative balances before releasing the local reservation. A queued job, status 202, authorization failure or missing echo cannot clear a sale. Keep v1 until adapted clients pass parity, interruption, conflict and rollback tests.
- Return scoped conflict detail with request ID, command ID, current version if visible, reason code and retryability. Resolve stock shortages, stale pricing, closed drawers and altered grants through authorized review. Record reviewer, decision, original linkage and compensating event. No automatic last-write-wins or deletion.
- Validate protected recovery imports against identity, site, tender and line arithmetic. Preserve conflicts, skip already acknowledged IDs and stage recovered work for review. The local JSON format is sensitive and lacks server attestation. Do not circulate files or erase browser storage as a repair.

The [stress report](../../frontend/docs/phase-12/OFFLINE_STRESS_TEST_REPORT.md) distinguishes browser results from injected failures. Real concurrent terminals, interrupted durable commits, delayed acknowledgments, storage eviction and safe update rollout remain integration gates.

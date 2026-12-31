# Offline architecture

## Connected cash pilot

[EasyInventoryDB](../src/offline/database.ts) v3 keeps all 15 v2 stores and adds three. `grants` holds the bounded signed feed, browser keys, sequence counter and seal state. `allowances` indexes the authorized item set by grant, SKU and exact barcode. `journal` holds frozen signed sales by UUID with unique grant and sequence, status, attempts, retry time and acknowledgment. No historical mock sale enters this journal. Keep connected and demo origins separate.

The [local checkout](../src/offline/pilot.ts) needs a live in-memory session initialized by an authorized server response. It verifies identity, time, feed and item digests, previous records, remaining quantities and limits in a read/write transaction. A successful append consumes stock through the journal projection and advances the grant counter together. Never show success before commit. A concurrent tab must read that committed state before its own sale. The dialog prints provisional evidence. A confirmed receipt comes from Django.

The [dispatcher](../src/offline/sync/pilot.ts) uses Web Locks, durable pending evidence and server idempotency. It uses foreground checks and manual retry. Browser network hints only describe a failed probe. A cached application shell cannot unlock sales after a restart. The waiting worker defers prompted updates for unsealed grants, pending entries, existing demo carts or queues and active selling routes. Auth and API responses stay outside the shell cache. See [pilot rules](../../docs/backend-handoff/OFFLINE_SYNC_PROTOCOL.md#phase-146-offline-cash-pilot) and [recovery](DATA_RECOVERY.md).

## Development mock workflow

An installation is the configured business installation ID, falling back to this single-business workspace's settings ID. A browser profile on one origin has one terminal UUID. A transaction has an immutable UUID, owner ID, stock site, parent branch, optional warehouse, terminal, installation, timestamp, lifecycle state and shift ID. A shift-free invoice explicitly records no drawer. Location selection in the register pins the selling site. Carts remain per operator, site and document mode.

The personal count and retry query use the same ownership filter. The terminal count includes other operators. Their pending lines reserve stock without exposing their customer, payment or receipt through the query projection. Unrelated shift openings and stock changes remain possible. Closing the affected shift, settling or reversing the pending document and changing its stock must wait. Messages identify the appropriate recovery action. Sign out preserves queue ownership. Administrators can coordinate recovery. Only the originating operator may dispatch a transaction. No owner transfer is provided.

This is client-side workflow isolation. The current browser hosts one business. A future multi-business deployment needs server-issued identifiers, separate storage namespaces and server-side authorization. Never use the local UUID as a credential.

## Database migration and dispatch

EasyInventoryDB v2 keeps every v1 store and primary key. New queue indexes cover ownership, shift and lease expiry. Logs gain operator/date ordering. Upgrade retains sales, carts, IDs and retry details. Missing ownership is derived from the existing workspace ID and current browser terminal. The original stock location remains authoritative. Parent branch and warehouse are resolved when the catalog next loads. No upgrade deletes records. A corrupt migration aborts and requires inspection.

An atomic IndexedDB transaction leases a row for 45 seconds, longer than the ten-second Axios timeout. No Web Locks or BroadcastChannel support is required. Each writer checks its lease again before logging or completing. An interrupted lease becomes claimable after expiry. Concurrent requests after a long suspension remain possible, so the backend must enforce idempotency. The original UUID and body survive retries. Acknowledgment requires the same installation, UUID, sale content and original payments in the workspace. The mock rejects changed rows with equal amounts. Completion writes a durable acknowledgment log and removes the queued row together. The local sale archive stays separate. Success is labeled mock or server according to runtime.

Pending becomes synchronizing, acknowledged, retryable failure, conflict (409) or manual review (permanent 4xx including expired credentials). Automatic retry delays start at four seconds and cap at five minutes, checked every 12 seconds while signed in. Manual mode requires an owner retry. A settings administrator can release an expired lease to review without sending an order as another user. No destructive queue reset exists.

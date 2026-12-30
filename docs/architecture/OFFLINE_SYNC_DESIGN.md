# Offline sales, acknowledgment and recovery

**Proposed contract.** API version and browser schema version are independent. Preserve [EasyInventoryDB version 2](../../frontend/src/offline/database.ts). No database upgrade or reset is part of Phase 13. See the [existing protocol](../backend-handoff/OFFLINE_SYNC_PROTOCOL.md) and [stress evidence](../../frontend/docs/phase-12/OFFLINE_STRESS_TEST_REPORT.md).

## Current behavior and bridge to the server

|Existing stores|Preserve and adapt|
|---|---|
|products, categories, productVariants, stockBalances, priceLists, taxRates|These are derived local catalog projections. [cacheCatalog](../../frontend/src/offline/repositories/sales.ts) overlays unsent sales and bulk puts rows. Add an authorized baseline with versions and explicit tombstones before incremental pull. Never apply pending deductions twice.|
|customers, posShifts|Refresh currently clears these caches. Do not assume they carry an offline identity, credit approval or trustworthy open shift. Minimize retained personal data.|
|terminalSettings, invoiceSequences|Local installation and terminal labels plus provisional numbering only. Pair with server identity through a supervised manifest. Never promote a browser counter to a legal number.|
|carts, sales, payments|Keep original UUIDs, frozen price, operator, location, tender UUIDs, sequence, dates and snapshots. Preserve incomplete legacy records for review. Never overwrite them with reconstructed data.|
|syncQueue, syncLogs|Preserve ownership, lease, attempts, next retry, errors and ack markers. Keep in-flight items fenced across tabs. Only the original authorized operator can resume normally.|

Current [dispatch](../../frontend/src/offline/sync/dispatch.ts) grants a 45-second tab lease. A stale lease cannot finish another attempt. The [v1 sender](../../frontend/src/offline/sync/send.ts) checks accepted UUID, installation, exact frozen sale and initial tender set including snapshot details. Later collections with `at` are excluded. Success atomically removes the queue item and adds `ack:<UUID>` in syncLogs. Catalog refresh occurs separately before completion. A crash between those commits must be safe to replay. A 409 becomes conflict, most other 4xx including 401 require review, 408/429 and temporary failures retry with min(300000, 2000 × 2^attempts) ms. Preserve manual and automatic retry controls.

## Proposed sequence

1. An authorized administrator pairs a known terminal and allowed branch/site with proof of possession. Issue a bounded offline grant tied to installation, terminal generation, user auth epoch, site, allowed operations, shift and expiry. A browser label is insufficient. Grant expiry, unreliable clock, missing enrollment, reboot without trusted proof or revoked rights block new offline activity. Existing sales survive. Require fresh session, CSRF and scope on reconnect. Revocation during disconnection cannot be instantaneous. Disable offline issue until risk limits are approved.
2. Pin catalog versions and local shift. Generate one UUID for checkout/cart/sale/command and distinct UUIDs for each tender before sending. Persist complete immutable details, provisional label, sale, payments, reservations and queue item in one Dexie transaction before receipt or drawer action. On quota/abort retain the cart and show failure. A committed local receipt is provisional. External UPI/card recorded locally remains unconfirmed. Hold uncertain settlements for reconciliation. No assumed payment success.
3. A single eligible tab claims a lease. Probe authenticated reachability and drain in capture order per terminal and shift. Stop dependent work on unresolved predecessors. Keep the original identity and exact envelope on every attempt. An operator, branch, terminal or installation change cannot rebind pending items. Logout locks local access and clears session projections.
4. POST /api/v2/sync/ with session, X-CSRFToken and Idempotency-Key equal to id. Bind the approved enrollment and grant proof separately to this request. Validate owner, dates, closed periods, catalog versions, grant, terminal, shift, lines, lots, price exceptions, tax, payment evidence and matching frozen assertions. Use [the same atomic checkout as online](../database/CONCURRENCY_CONTROL.md). Store frozen input, sealed result or scoped conflict. A lost acknowledgment is resolved by GET /api/v2/sync/{commandId}/ or retry with the same key. Never generate a replacement UUID merely because of timeout.
5. Accept only a committed posted result for this sale, exact original echo, matching owner and command, tender set and returned effect references. An HTTP 202, empty response, mismatched echo, foreign workspace, unknown status or mere job completion is insufficient. Within one local transaction, record acknowledgment, reconcile reservations to the included server positions and finish the queue under its lease. Keep the sale and receipt evidence. If effect deltas are unavailable, keep a marked overlay until a read at or beyond the returned positions. Block conflicting edits during refresh.
6. On failure keep the original. Reauthenticate on 401, suspend for scope review on 403, honor Retry-After, jitter transient retries and show operator-visible errors. For stock, price, shift, tax, terminal, period or tender conflicts, lock the local record for supervisor review. Two offline tills may sell the same last unit. The server serializes postings and flags the losing record for physical, payment and customer reconciliation. Never silently reprice, discard, force negative stock or assume preallocation.

## Example exchange

Synthetic **shape examples** validated against the Phase 12 schemas. Short references illustrate a legacy sale without a seller snapshot. Its frozen rows also pass the existing recovery validator in a synthetic version 1 envelope. This is a format check only. Never submit such an incomplete record without review. Production validation requires full versioned evidence, registration binding and authoritative result positions, which the proposal still lacks. The two replies are mutually exclusive scenarios for the same request.

Request with Idempotency-Key `5aa5aa88-1011-4ecc-89bc-691ee7155dd9`

```json
{
  "id": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
  "installation": "store1",
  "operator": "op1",
  "created": "2026-12-30T05:00:00Z",
  "checkout": {
    "cartId": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
    "scope": {
      "branch": "b1",
      "terminal": "t1"
    },
    "shift": "s1",
    "kind": "Normal invoice",
    "lines": [
      {
        "product": "sku1",
        "productVersion": 4,
        "quantity": 1,
        "expectedPrice": "5000"
      }
    ],
    "taxMode": "Exclusive",
    "region": "Local",
    "tenders": [
      {
        "id": "54d5fc8d-6599-47a4-9393-f665c1ac321a",
        "method": "Cash",
        "amount": "5000"
      }
    ],
    "onAccount": false
  },
  "frozen": {
    "id": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
    "installation": "store1",
    "branch": "b1",
    "terminal": "t1",
    "warehouse": "",
    "shift": "s1",
    "sale": {
      "id": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
      "name": "LOCAL-27",
      "date": "2026-12-30",
      "kind": "Normal invoice",
      "location": "b1",
      "operator": "op1",
      "terminal": "t1",
      "shift": "s1",
      "amount": "5000",
      "cost": "3000",
      "tax": "0",
      "lines": "[{\"product\":\"sku1\",\"qty\":1,\"name\":\"Sample\",\"price\":5000,\"amount\":5000,\"hsn\":\"\",\"gst\":0,\"tax\":0,\"discount\":0}]",
      "at": "2026-12-30T05:00:00Z",
      "sequence": "27",
      "customer": "",
      "taxMode": "Exclusive",
      "region": "Local",
      "discount": "0",
      "currency": "INR",
      "channel": "Drawer"
    },
    "payments": [
      {
        "id": "54d5fc8d-6599-47a4-9393-f665c1ac321a",
        "method": "Cash",
        "amount": "5000",
        "name": "LOCAL-27",
        "date": "2026-12-30",
        "location": "b1",
        "document": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
        "operator": "op1",
        "terminal": "t1",
        "shift": "s1",
        "customer": "",
        "currency": "INR",
        "channel": "Drawer"
      }
    ]
  }
}
```

Success or identical replay

```json
{
  "accepted": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
  "echo": {
    "id": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
    "installation": "store1",
    "branch": "b1",
    "terminal": "t1",
    "warehouse": "",
    "shift": "s1",
    "sale": {
      "id": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
      "name": "LOCAL-27",
      "date": "2026-12-30",
      "kind": "Normal invoice",
      "location": "b1",
      "operator": "op1",
      "terminal": "t1",
      "shift": "s1",
      "amount": "5000",
      "cost": "3000",
      "tax": "0",
      "lines": "[{\"product\":\"sku1\",\"qty\":1,\"name\":\"Sample\",\"price\":5000,\"amount\":5000,\"hsn\":\"\",\"gst\":0,\"tax\":0,\"discount\":0}]",
      "at": "2026-12-30T05:00:00Z",
      "sequence": "27",
      "customer": "",
      "taxMode": "Exclusive",
      "region": "Local",
      "discount": "0",
      "currency": "INR",
      "channel": "Drawer"
    },
    "payments": [
      {
        "id": "54d5fc8d-6599-47a4-9393-f665c1ac321a",
        "method": "Cash",
        "amount": "5000",
        "name": "LOCAL-27",
        "date": "2026-12-30",
        "location": "b1",
        "document": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
        "operator": "op1",
        "terminal": "t1",
        "shift": "s1",
        "customer": "",
        "currency": "INR",
        "channel": "Drawer"
      }
    ]
  },
  "outcome": {
    "commandId": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
    "resourceId": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9",
    "version": 1,
    "postedAt": "2026-12-30T05:10:00Z",
    "invoiceId": "doc42",
    "number": "DEMO-42",
    "paymentIds": [
      "54d5fc8d-6599-47a4-9393-f665c1ac321a"
    ],
    "movementIds": [
      "m9"
    ],
    "journalId": "j8",
    "balance": "0",
    "status": "posted",
    "auditId": "a1"
  }
}
```

Alternative 409

```json
{
  "detail": "Reconcile the selected stock.",
  "code": "stock_changed",
  "requestId": "r41",
  "resourceId": "sku1",
  "currentVersion": 5,
  "retryable": false,
  "commandId": "5aa5aa88-1011-4ecc-89bc-691ee7155dd9"
}
```

## Incremental catalog and reconciliation

Use separate global master and site streams. Within the posting transaction lock the relevant feed_clock rows in fixed order as the final serialization point. Increment each high_water by its event count and append feed_change positions, resource version, command identity and tombstones before commit. Avoid advancing past uncommitted lower positions. A new terminal receives a consistent scoped snapshot at a vector of high waters. Materialize a bounded snapshot or hold a server snapshot across its preparation. Do not page live mutable rows as if frozen.

Pull after each position to a pinned upper vector under the current grant. Return ordered references with authorized values at the stated version, or rebootstrap if that version cannot be supplied. Collapse superseded references only within a consistent window. Keep a command's changes consistent across streams by staging pages until the vector is complete. Apply changes, deduplicate versions, account for pending UUIDs already posted and advance local cursors atomically. Confirm positions only after local commit. Repeated pages are harmless. A gap, grant epoch change or cursor below floor requires a scoped snapshot refresh that preserves outstanding items. Retain deletion markers through the published recovery window. A cursor never acknowledges a sale.

## Recovery boundaries

Preserve [review-only recovery](../../frontend/docs/DATA_RECOVERY.md). Use an authorized encrypted transfer for sensitive exports. Validate version, size, count, content, installation, terminal and operator in isolation. The current recovery envelope accepts version 1, at most 5,000 items and at most two initial tenders per item. A new split policy must version the recovery reader as well. Check the server status and original payload before any replay. Duplicate files, modified UUID contents and unknown mappings remain in review. An approved successor references a sealed conflict through command.predecessor and recovery_event. Confirm there is no prior posted effect or unresolved capture. For a corrected sale create a new linked cart and command identity, retain the original unmodified and require an explicit resolution receipt. Replaying the old UUID continues to return the old conflict. Link the original and corrected evidence and reconcile both before releasing reservations. Do not treat supervisor review alone as sale acknowledgment.

v1 submissions may lack product versions, grants or authenticated IDs. Freeze their exact original envelope and use an explicitly versioned compatibility reader when mapping is proven. Otherwise hold for reconciliation. Never fabricate missing prices or identity and never send demo sales to production. Future additive storage for baseline/cursors must pass v2 upgrade, interrupted write, two-tab, old client and service worker tests. Defer worker activation during carts or pending sales. Browser eviction or device loss can destroy unsent data. Establish managed terminals, storage monitoring, recovery exports and loss procedures before pilot.

# Background work and failure recovery

Redis serves as a private broker and optional replaceable cache or rate-limit store. Separate workloads and credentials. Avoid cache eviction policies on broker data. Never use Redis as the record of payment, stock, permission, shift, series, job completion or command acknowledgment. PostgreSQL remains authoritative. Workers run the same reviewed release as the web process.

## Delivery

- Insert `operations.job` in the transaction that makes the work necessary. Derive a stable dedupe key from task kind, source identity/version, parameters and permitted scope. Commit before publishing a small job UUID. An after-commit nudge reduces latency. A periodic database sweep recovers lost publication.
- One Beat schedules scans, summaries and maintenance. Prevent overlapping windows by unique task and window keys. Claim due rows with short database locks. Worker obtains a fresh lease token, increments attempts, renews during work and compares the token on finalization. A lost worker becomes retryable after expiry. Ignore finished, cancelled or superseded work. Redelivery is expected. See [Celery tasks](https://docs.celeryq.dev/en/stable/userguide/tasks.html) and [periodic scheduling](https://docs.celeryq.dev/en/stable/userguide/periodic-tasks.html).
- Proposed states are queued, running, waiting, succeeded, failed and cancelled. Start with five transient retries, exponential delay from 30 seconds with jitter capped at 15 minutes. Bound runtime, payload size, concurrency and memory by queue. Permanent validation errors go directly to review. Record sanitized failure codes. Expired artifact links require reauthorization. Operator redrive uses the same logical key.
- Recheck active requester and source access before reading data and before delivery. Use immutable private file keys, checksum and atomic publication. Pass references only through the broker. When external delivery status is uncertain, reconcile by provider/message identity before retry. Do not promise exactly-once email or physical printing.

|Queue|Inputs and idempotency boundary|Safety rule|
|---|---|---|
|imports|File digest, mapping version, actor and confirmation ID|Parse and validate isolated preview, headers, limits, duplicates and row errors. Recheck versions and apply an approved bounded catalog batch atomically. No silent partial success or opening stock via CSV. Block oversized batches until a staged promotion design is approved.|
|reports|Kind, scoped filters, cutoff, revision, locale and format|Shared snapshot for totals and rows. CSV escape formulas and controls. Excel only after exporter review. Never publish inaccessible columns.|
|documents|Snapshot ID, digest, template version and paper|Generate PDF in isolation with trusted local assets. Disable external fetch. Reprint marks copies, never reissues.|
|delivery|Event, recipient, channel and template version|Respect opt-ins and access, deduplicate alert crossings and scheduled summaries by local day. Never include full sensitive records in email.|
|attendance|Employee, affected day, punch watermark and policy|Recompute derived day from original punches, handle overnight corrections. No autonomous pay decisions.|
|maintenance|Feed floor, alert scan, outbox recovery and retention window|Review low/zero stock, expiring lots, stale leases, pending sync and backups. Block destructive cleanup on legal hold or unresolved evidence.|

No worker may finalize a checkout, allocate stock, close a drawer, issue a number, approve a refund or post a journal as a delayed substitute for the initiating transaction. A worker may retrieve verification evidence. Recognition still requires a guarded posting command. During broker outages report delayed jobs and resume from the database. Monitor oldest due job, retries, lease expiries, terminal failures, last Beat tick and queue depth.

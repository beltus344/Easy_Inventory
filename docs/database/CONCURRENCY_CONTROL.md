# Command transactions and contention

The React application's revision check protects a particular MSW workspace snapshot. It cannot arbitrate two databases, devices or stale overlapping edits. The proposed API uses resource versions for mutable records, source-specific facts for immutable records and a command identity for every posting.

## Unit of work

1. Bound request size and parse the versioned DTO. Authenticate, verify CSRF, rate-limit and resolve caller, operation and scope. Validate UUID syntax and equality of header and body. Canonicalize typed inputs deterministically, including operation, target, original scope, version, ordered legs and frozen data. Exclude CSRF, session, request trace and retry timing. Retain digest algorithm and schema version. Never hash away a material difference.
2. Begin a short PostgreSQL READ COMMITTED transaction. Acquire shared guards on actor, relevant grants, installation and terminal in stable order. Privilege changes must acquire conflicting guards and increment the same epochs. Recheck authority, including status reads. Reserve `command.id` by insert with conflict-do-nothing. The initial allowed state is provisional inside this transaction. Commit enforcement requires final evidence. A concurrent insert waits. On loss, issue a **new statement** to read the winner. If the winner rolled back, retry reservation. Same authorized actor, installation, operation, terminal, payload and UUID return the stored result or conflict. Other content gets 409 duplicate_mismatch. Unauthorized callers get no ownership oracle.
3. For a new command, record immutable offline input where applicable. Establish a savepoint. Lock the required facts in the order below. Recheck versions, cumulative limits, periods, pricing, stock and approvals under lock. Build all effects, including balanced journal, series and snapshot when required. Write redacted audit and durable job intents. Record changes, outcome and effect IDs in this transaction. Send success only after commit.
4. For a deterministic business conflict, roll back to the savepoint, write a scoped conflict, denial audit and final conflict state. No business effects survive. Replay returns that result. A reviewed corrected command needs a new UUID and predecessor. Validation failures before reservation have no committed effects. On unknown errors, lock timeouts, deadlocks or deferred-check failure roll back the **entire** transaction. Never record a successful partial command.
5. Bound transient retries with jitter and original identity, for example up to three server attempts for serialization/deadlock errors. Then surface temporary unavailability and request ID. When commit status is unknown query the primary by UUID before retry. No network, printer, email or provider call inside locks.

## Global order

Use stable ordering within each class by table and UUID or full natural key. Precompute the lock set and restart if discovery would invert it. For mutually dependent grants, edits and postings use the same actor order.

1. Authorization guards, command reservation and predecessor. Use installation-level exclusive guards only for setup or scope-wide changes.
2. Fiscal year, period, registration and rule versions, with shared locks during posting and exclusive locks for closure or rule changes.
3. Site, shift and cart, party/credit account, then order and lines, deliveries, original documents, original tenders and verification authority. Sort multiple documents and returned lines. Lock existing parent even when no child exists.
4. Catalog parents, SKU, applicable price and conversion guards, then serials and balances sorted by site, SKU, lot, serial and condition with fixed null ordering. Shared guards allow unrelated sales. Closing or inserting a price must conflict with a reader's stable SKU guard. Create missing zero buckets in the same key order using the unique key before taking row locks.
5. Number series, journal dependencies and final feed clocks ordered by stream and site. Acquire account validity guards before any ledger line insertion, including manual journal operations. Hold through commit. No update of earlier resources after taking a later lock unless already covered.

Prefer row locking for hot known records. Avoid locking the entire installation for every checkout. Serialize rare tree edits, first setup, first series creation and price intervals on a stable guard or scoped transaction advisory lock with a documented namespace. Use SERIALIZABLE with whole-transaction retries for predicates lacking a safe guard. Never use SKIP LOCKED for stock or settlement. It is suitable for claiming independent jobs. Review [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html) and test real two-connection races.

## Acceptance schedules

|Two sessions|Required outcome|
|---|---|
|Two tills read final unit at v7|A commits one deduction v8. B rechecks v8 and gets stale/stock conflict. One invoice, no negative quantity. If A aborts B can win.|
|POST, timeout, concurrent retry|One command, outcome, set of tenders and movement legs. Every authorized retry gets identical effect IDs.|
|Same cart or tender under another key|Unique sale cart or payment identity and locked original reject a second recognition. Review the first command.|
|Count vs sale, or archive vs new receipt|Count requires refreshed evidence. Archive guard either sees stock or prevents new receipt.|
|Opposite transfers and missing destination bucket|Identical lock order yields serialized, conserving movements or retry. Never observe a half-transfer.|
|Concurrent invoice collections, credit sales, PO receipts or refunds|Lock the parent, recompute outstanding and caps after wait. Never exceed authorized limit.|
|Period/shift closure or grant revocation vs posting|Order by shared guards. A command commits before closure or fails after revalidation.|
|Crash before commit, after commit, during publish|No effects, durable replay or recoverable job respectively. Fault-inject each boundary including deferred checks.|

These are proposed PostgreSQL integration tests. Browser test results do not establish these guarantees.

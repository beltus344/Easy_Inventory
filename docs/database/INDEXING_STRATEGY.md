# Index and read strategy

Start from the exact B-tree keys in the [dictionary](DATA_DICTIONARY.md). Avoid generating a redundant single-column FK index when an unconditional leading key already covers it. Keep partial and null-aware uniqueness for correctness even when unused by a query planner. Check the generated migrations for implicit Django indexes.

|Read or contention point|Plan|Measurement and fallback|
|---|---|---|
|Scanner and POS lookup|Exact barcode value or normalized SKU → active SKU → effective authorized price and balance. Match time and scoped/global rules explicitly.|Test leading zeros, duplicate codes and hot SKUs. Use a normalized prefix index if measured search needs it. Consider pg_trgm only after evaluating substring search and extension cost.|
|Branch and warehouse stock|Resolve permitted sites first. Seek bucket by site, SKU and tracking dimensions. Aggregate saleable units by SKU only within permitted sites.|Compare plans for one SKU across sites and all SKUs in one store. Add SKU-first index only for demonstrated scans.|
|History and counts|Seek movement by bucket and version, or local date then command. Fetch ordered legs of one source through FK indexes.|Verify running totals against a consistent snapshot. Avoid summing full history in checkout.|
|Reporting|Filter document, payment and journal headers by scope and bounded business date before joining facts. Aggregate each child set separately before combining to avoid line × tender fan-out.|Measure large day/month and broad year-end reports. Add partial covering keys or asynchronous as-of exports after measurement.|
|Open items|Use party/date and allocation and offset FKs. Lock the document for collection. Group by due date and direction.|Reconcile independently to control accounts. Introduce rebuildable summaries only if bounded reads miss targets.|
|Replay and pull|UUID command PK then unique command result. Stream and position keyset for changes. Claim due job by state and run time.|Measure hot global clock, queue age, cursor lag and crash recovery. Expiry sweep uses lease index.|
|Audit and attendance|Scope/actor and time, employee and event time, source event uniqueness.|Review time range scans, retention and write amplification. Keep identifying fields out of general indexes.|

Use a stable allowed ordering with UUID tie-breaker. Encode filter, order, high-water mark and scope in the cursor. Enforce a server page limit. Reject mixed page and cursor parameters. Count and fetch in the same snapshot when exact totals matter. Use bounded eager loading and assert query counts per page. Label report cutoff and stale projections. The [browser benchmark](../../frontend/docs/phase-12/PERFORMANCE_REPORT.md) measures client work only.

Before rollout, benchmark on isolated representative hardware with at least 10k SKUs, 50k sales, multiple sites, concurrent cashiers and skewed hot items. Record p50/p95/p99, throughput, lock waits, deadlocks, WAL, write latency, buffers, index bloat and storage. Inspect EXPLAIN with execution statistics only against disposable fixtures. Tune vacuum/analyze for hot balances and jobs. Check slow statements without parameters. Do not partition until measured need justifies a tested strategy for global UUID uniqueness, foreign keys, retention and restore. No PostgreSQL performance numbers exist yet.

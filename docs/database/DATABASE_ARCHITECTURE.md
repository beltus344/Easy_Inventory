# PostgreSQL design for Easy Inventory

**Design for review.** One installation owns a single business, one PostgreSQL database and an independent backup and key boundary. A second business requires another installation. One approved installation UUID persists through a restore. A staging copy has separate keys, clients, data and routing. The [original requirements review](../phase-13/REQUIREMENTS_RECONCILIATION.md) records why.

Read the [101-table dictionary](DATA_DICTIONARY.md), [33 ER views](erd/README.md) and [218 relationships](erd/RELATIONSHIPS.md) together. Counts include explicit junctions and rebuildable projections. Django internals such as migration history, optional extensions, indexes and report queries are outside these counts. Use explicit physical names and consistent ORM quoting. Review generated identifiers against the chosen server before first migration.

## Ownership and grains

|Domain|Facts stored once|Read model or configuration|
|---|---|---|
|Access|User, role and permission links, branch and warehouse grants, session and terminal authority|Effective rights from live role intersection with allowed scope. A job title grants nothing.|
|Business|Profile, registrations, years, branches, sites, warehouses, terminals, document policies and series|Singleton settings for validated print, tax, payment and offline preferences. Typed non-secret operational settings for limits, backup notices and alert thresholds.|
|Catalog|Product family → one or more SKUs → codes, units, time-bound conversions and prices. One default SKU for a simple product.|Nested categories use adjacency. Subcategories are children. Brand, image and description belong to the family. Attribute values are validated against the variant definition. MRP, reference purchase, selling, wholesale and assigned customer rates have different lists. Never infer precedence across lists.|
|Stock|One signed movement per bucket and effect, one transactional balance per bucket, cost effects per movement|Derive branch totals, opening and closing, low and out-of-stock alerts, expiry lists and inventory history. Lot/serial custody comes from buckets.|
|Buying|One party may have supplier and customer extensions. PO, lines, decisions and deliveries separate from supplier invoices. Receipt matches allocate invoice lines to delivered quantities.|Purchase history, outstanding amounts and supplier statements derive from documents, returns, offsets, allocations and ledger.|
|Selling|Shift, optional shared cart, sale and primary document, linked credit or debit, positive tender amounts and refund links|Sales lines use document lines. Reprints use one immutable snapshot. Pending local carts and unsent tenders remain browser-owned.|
|Books|One chart, periods, immutable journals and lines, payment destinations and drawer evidence|Income and expenses classify posted journal lines. Cashbook and bank book select their accounts. Derive AR/AP from open items, reconcile to control accounts. Never update a second customer balance.|
|Tax|Versioned registration, policy, classification and component rates, frozen line components|Aggregate by issue date, registration, jurisdiction, direction and type including corrections. Separate input/output schedules and exports require review.|
|Staff and devices|Employment intervals, optional restricted pay terms, planned shifts, device bindings and immutable punches|Workday is a recomputable summary. Derive late/early, hours, missing punches and self-service history under approved shift rules.|
|Delivery and operations|Durable command and outcome, scoped change stream, conflict and recovery history, audit, jobs and notifications|Redis contains replaceable work signals. Reports and dashboard read the committed facts. No dashboard totals table.|

## Identifiers and scope

Use opaque UUIDv4 for new master and movement IDs, client UUIDs for supported commands, carts, sales and tenders, and separate unique human references. Freeze generated UUIDs before first send. Lookup legacy strings through an explicit reviewed import manifest. Never derive ownership from an ID. Counters and version numbers are bigint, independent of primary keys. Preserve leading zeros in all codes.

Each branch has exactly one shop site and zero or more warehouse sites. A warehouse extends exactly one warehouse site. One terminal belongs to one branch, and can operate only on paired sites within it. A branch total sums its sites once. An absent warehouse in a checkout scope resolves to that branch's shop only. A missing list filter means the authorized subset. For a transfer check both endpoints. Central catalog records do not grant rights to site prices, stock or cost. A branch registration can change prospectively, while issued documents retain their own registration.

## Values at the boundary

- Use bigint paise for amounts and balances, numeric(24,8) paise per unit for high precision rates, numeric(20,6) for quantity and numeric(9,6) for percentage points. Use Decimal or rational intermediates with enough precision for multiplication and aggregation. Validate digit count, scale and range **before** database coercion. Reject nonfinite values, rounding during transport, overflow and unsafe conversion to JS numbers. Percentages use 0–100 unless a tighter policy applies.
- Keep existing string paise within JS safe bounds. Use versioned fixed-point strings for fractional quantities and fractional unit paise. Exact countable pieces have scale zero. Whole grams for weighed products remain valid. Reject lossy unit conversion. See [financial examples](FINANCIAL_TRANSACTION_DESIGN.md).
- Use timezone-aware UTC instants, ISO 8601 with explicit offset on the wire, and local date columns. For example, 2026-12-29T18:30:00Z starts 30 December in Asia/Kolkata. Convert local report dates into half-open UTC ranges. Store capture, receive and issue times separately. Verify the requested business date, shift, year, timezone and open period under lock. Late/offline postings across midnight or closure need review. Preserve the original timezone and dates in evidence.
- Typed JSON is limited to validated, size-bounded versioned facts such as a frozen rendering, cart, contact settings or original submission. Never treat it as the only authoritative copy of postings, permissions, totals or foreign keys. Media references point to immutable private versions. Retain referenced assets through document retention.

## Worked identities

Short labels here stand for UUIDs. B1/shop and B1/W1 are distinct sites. A receipt for SKU Rice at W1 creates a +2,500 g movement. Transfer 1,000 g to shop adds −1,000 and +1,000. Selling 250 g at shop leaves W1 at 1,500 g, shop at 750 g and B1 at 2,250 g. A return to damaged stock changes custody without increasing saleable quantity. A price change tomorrow leaves the original issue rate and cost evidence intact.

[Enforcement](DATABASE_CONSTRAINTS.md) · [Query strategy](INDEXING_STRATEGY.md) · [Migration plan](MIGRATION_STRATEGY.md) · [Decisions awaiting approval](../phase-13/OPEN_DECISIONS.md)

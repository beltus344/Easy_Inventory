# Architecture decision register

The [source reconciliation](../phase-13/REQUIREMENTS_RECONCILIATION.md) documents precedence. **Fixed** reflects user direction. **Proposed** requires review before implementation. **Open** items have owners and release gates in the [approval register](../phase-13/OPEN_DECISIONS.md).

|ID|Status|Decision and consequence|
|---|---|---|
|A01|Fixed|Easy Inventory, standalone and self-hosted. One business per installation and database. Many sites, staff and terminals. No public signup or subscription system.|
|A02|Fixed|Preserve React, Dexie v2 compatibility and frontend-only local setup. Prioritize retail and supermarket. Gate other industries.|
|A03|Fixed|Python, Django, DRF, PostgreSQL, Redis and Celery as a modular monolith. Production on existing VPS through Coolify. No local Docker prerequisite.|
|A04|Approved for sessions only|Same-origin cookie sessions and CSRF for the PWA, independently scoped device grants. Server-side revocation requires live authorization checks.|
|A05|Approved for location identity only|A branch has a shop site plus warehouse sites. Every physical movement uses a site, SKU, tracking and condition key. Branch summaries cannot be posted to.|
|A06|Proposed|Immutable movement and journal ledgers, transactional stock projection, one sealed command result. Pay the cost of ordered locks to prevent double effects.|
|A07|Proposed|Primary sale issue with immutable snapshot, other notes linked. Separate receiving, supplier invoice, allocation and payment. Requires sign-off on corrections and series.|
|A08|Proposed|Integer paise with precise decimal units and quantities, UTC instants and explicit local date. Keep fractional API schema versioned.|
|A09|Proposed|Resource and command endpoints plus scoped cursor feeds, original frozen echo and idempotent replay. Retire mock batch writes by aggregate.|
|A10|Proposed|Transactional job intents, private broker, one scheduler, idempotent workers, encrypted off-site recovery. No delayed core financial posting.|
|A11|Open|Tax, ledger mapping, costing, offline numbers, credit/refund policy, privacy, hardware and measured capacity gate release.|

## Phase 14.1 approvals

These entries update the corresponding [Phase 13 review items](../phase-13/OPEN_DECISIONS.md) for the foundation. The historical proposals remain available for comparison.

|Decision|Approved scope|Still open|
|---|---|---|
|D01|One business in one database. A modular monolith owns accounts, business configuration, access and audit. Each branch has at most one shop site plus warehouse sites. Terminals are branch-owned with explicit site links. Future stock is location-specific over a shared catalog.|Party visibility, movement and allocation rules, primary issue policy and non-POS billing identity.|
|D09 · foundation|Custom UUID user, Django server sessions, DRF with explicit CSRF even on anonymous writes, operator-controlled bootstrap, application roles, scoped branch and warehouse grants and revocation. No public registration. No implicit Django superuser privileges.|Final delegation and separation-of-duty policy, MFA, privileged recovery, idle and absolute limits, offline grants, privacy, retention, incident response and key rotation.|
|D11 · technology family|Native Python 3.12, Django 5.2 LTS, DRF, Psycopg 3 and PostgreSQL 16.16 or a subsequent PostgreSQL 16 patch. Local database address `127.0.0.1:5434` supersedes older examples. Redis and Celery remain planned. Same-origin v1 authentication and v2 resources can coexist.|Production patch review, extensions, schema publication, v1 retirement, pagination for later modules, conflicts, migration windows, imports and pricing.|

### Implemented differences from the conceptual dictionary

- Reuse Django groups, permissions, membership and grant tables, database sessions, password hashes and signed expiring reset codes. The user’s authorization epoch invalidates prior sessions. Delegated access changes use it as a version check. See the [physical schema](../../backend/README.md#schema-and-limits).
- An unclaimed installation can exist before business details are known. A constrained singleton holds either an expiring activation or a claimed digest. Completion requires identity fields, clears both digests and saves the owner, locations and preferences in one transaction. A PostgreSQL advisory lock covers the first insert. Composite foreign keys protect branch ownership.
- Django owns only the [marked operations](../backend-handoff/API_SPECIFICATION.yaml). Connected mode keeps server identity and location choices in memory. The React demo and its existing IndexedDB v2 queue remain separate. The initial application-level audit trail predates command references.

No financial, statutory, operational, privacy or production policy receives approval through these entries.

## Phase 14.2 implementation decisions

- **A01, D01, D09.** One database holds the installation catalog and contact directories. Each user needs an active branch assignment and the relevant [action grants](../../backend/README.md#catalog-and-contacts). A branch limits authorization context. It does not partition product identity. Contact sharing across branches is a local evaluation assumption pending a privacy decision. No automatic customer and supplier identity merge or terminal enrollment is available.
- **A06, A09.** For these online writes a UUID represents both the command and its idempotency key. A locked actor row, transaction-scoped PostgreSQL advisory lock on the key and unique command primary key protect concurrent attempts. The fingerprint covers the operation, resource, version, supplied context and validated fields. Replays require current authorization. Business changes, result and audit records commit together. Conflicts roll back business changes to a savepoint and record a conflict result. Validation and authorization failures leave no command. Status and audit omit raw request bodies. The application exposes no edit or delete endpoint for results. Privileged database changes remain a separate control.
- **A08, D11.** API prices use integer paise strings. Price lists distinguish retail, wholesale, MRP and reference purchase prices. Rates, prices and unit ratios take effect on server change and retain the previous interval. Scheduling, price precedence, inventory valuation, statutory calculation and discount application remain open. Catalog and contact writes serialize within each domain to protect hierarchies, references and duplicate checks. Measure contention before scaling imports or adding transactional workloads.
- **A02, A09.** Connected pages use resource queries and bounded synchronous CSV. A browser refresh can lose the in-memory retry key. Durable pending commands, server acknowledgments, scope-specific feeds, revocation and conflict recovery need a separate offline design before enabling connected offline writes. Keep all mock v2 records isolated.

## Phase 14.3 implementation decisions

The [draft boundary](../database/FINANCIAL_TRANSACTION_DESIGN.md#phase-143-draft-boundaries) implements the requested accounting and billing structure. The [open decisions](../phase-13/OPEN_DECISIONS.md) still govern authoritative use.

|Decision|Current behavior|Review required and consequence|
|---|---|---|
|A06, A08, D03, D07|Exact paise strings, exact quantities, explicit line discounts and catalog tax metadata. No tax or payable calculation.|Finance and the tax adviser should compare line and document rounding with signed examples, including inclusive extraction, exclusive addition, odd-paise splits, stacking and document discount distribution. Reject inexact drafts until a rule is selected.|
|D04|Reuse the configured financial year, create explicit periods and start with an empty chart. Draft journal lines must balance.|Approve year boundaries, recognition dates, chart and control mappings, opening balances, period close and independent reopening authority. Prefer linked, equal-and-opposite reversals over amendments. Ledger posting and corrections stay blocked.|
|D03, D05|Register inactive business or registration series. Store print preferences separately. Test counters and frozen estimates in isolation.|Confirm GST registration ownership, permitted formats and scopes, gap review, corrections, cancellation and linked credit/debit note eligibility before activating any stream. Drafts have no fiscal number.|
|D09|Default grants distinguish financial setup, branch drafts and scoped audit. See [roles](../../backend/README.md#accounting-and-billing).|Review maker and approver separation and branch authority before adding any post, issue, reverse or reopen action. No existing role has these powers.|

## Phase 14.4B inventory decisions

The [connected ledger](../database/INVENTORY_LEDGER_DESIGN.md#phase-144-connected-operations) uses a shared submission command as the document key. This preserves prior single-line IDs, replay keys and movement links. A different authorized person reviews orders, transfers, counts and returns. Adjustments use explicit permissions and a reason. An incident records evidence only. Settlement of shortages and losses requires a separate policy.

Supplier comparison covers one entire receipt and one supplier draft revision in the same branch. The service checks supplier identity and duplicate invoice references, then compares quantities, units and agreed rates by SKU. Discounts require review. A later draft version supersedes the comparison. Split invoices, combined receipts, credit notes and recognition of liability need approval.

Moving weighted average remains a candidate. The following decisions block authoritative valuation.

|Area|Policy required|
|---|---|
|Pool and opening stock|Choose installation, registration or site scope per SKU and approve evidence for opening quantities and unit costs.|
|Acquisition|Specify purchase discount allocation, freight and landed cost allocation and exclusion of recoverable GST.|
|Returns and transfers|Decide original versus current cost on purchase returns and how value follows dispatched, in-transit and received units.|
|Exceptions|Define treatment of quarantined, damaged and written-off units and restrictions on backdated movements, closed periods and recalculation.|
|Precision|Approve rate precision, movement rounding, residual paise allocation and reconciliation to accounting control totals.|

FEFO guides physical selection independently. Neither catalog reference prices nor supplier comparison amounts establish inventory value. Financial journals, statutory GST calculations, payments, credits and automatic write-offs remain disabled.

## Phase 14.5 local operating decisions

The approved [connected register](../../backend/README.md#local-connected-register) is limited to local evaluation. Eligibility requires an unregistered INR installation, explicit non-taxable status, no nonzero GST and a current whole-paise retail price within any MRP. No override, credit or discount path is enabled. Exact base quantities determine totals. Reject fractions of a paise. Receipt UUIDs are internal references.

An assigned operator and terminal each have at most one open or pending shift. A separate Manager or higher reviews cash adjustments, count variances and full original-site returns. Cash-only refunds use the requesting drawer. Manual electronic payments remain unverified. Under the original 14.5 rules, electronic and mixed returns blocked closure. Held carts do not reserve goods.

Phase 14.5B permits an independent reviewer to [accept responsibility](../backend-handoff/TRANSACTION_RULES.md#connected-register) for an approved, fully allocated single UPI or card return. The obligation remains outstanding. Split sales still block closure. The [checkout recovery protocol](../backend-handoff/OFFLINE_SYNC_PROTOCOL.md#connected-checkout-recovery) requires a confirmed outcome before reconciliation.

Open decisions include resolving electronic returns, partial refunds and reversals, interrupted operator access, collection of receivables, GST components and rounding, override authority, discount allocation, statutory series, recognition, account mappings, inventory cost and journal treatment. Production operation and payment gateways require separate approval.

## Phase 14.6 local offline decisions

Approve one supervised browser grant for one previously authenticated cashier, open drawer, terminal and selling site. A separate authorized Manager or higher issues exclusive physical stock. Eight hours, 100 sales and ₹25,000 gross retained cash are cumulative hard ceilings. The first limit reached ends new sales. Reconnects do not renew exposure. Only cash and provisional receipts are allowed. Require online verification after reload, restart or logout. Use the same IndexedDB with three additive v3 stores. Preserve the v2 demo queue independently.

The cashier seals the full manifest and a different authorized supervisor verifies before release. Enrollment replacement requires completed reconciliation and a new shift. Revocation, expiry and conflicts never free stock. Keep [physical evidence](../backend-handoff/TRANSACTION_RULES.md#offline-posting) when an exchange cannot post. Approval is still needed for lost profiles or keys, successor commands, missing goods, unmatched cash, off-device restoration, emergency release and production retention. Until then these cases block clearance.

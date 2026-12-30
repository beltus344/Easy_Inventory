# Implementation readiness and acceptance gates

**Design ready for review. Backend implementation awaits explicit approval.** The [architecture report](ARCHITECTURE_REPORT.md) covers observed verification. No live PostgreSQL, Django, Redis, payment, physical hardware or restore result is implied.

|Boundary|Available now|Evidence that must come later|
|---|---|---|
|Foundation|Stable frontend, versioned proposal, data dictionary and dependency order|Approve module boundaries and supported runtimes. Exercise fresh and upgraded PostgreSQL schemas with custom user first.|
|Security|Eight-role comparison, scope rules, bootstrap and cookie proposal|Cross-role direct API tests, CSRF, epoch expiry, last-owner protection and redaction across aggregates, jobs, devices and backups|
|Inventory|Bucket, ledger and lock rules|PostgreSQL races for stock, late approval, archived SKUs and negative inventory. Select approved cost basis.|
|Purchasing|Receipt/bill matching and returns|Prove cumulative limits across several orders, deliveries, invoices, returns and payables. Review clearing.|
|POS and finance|Calculation examples, issue cardinality proposal and command boundaries|Accountant-approved fixtures. Prove one commit under concurrent checkout, timeout, uncertain payment, credit, reversal and period closure.|
|Offline|Current Dexie evidence, schema-compatible examples and proposed feed|Two physical terminals, old clients, cursor consistency, storage loss and original operator recovery against server. Prove no double issue.|
|Platform|Release topology, queues and restore procedure|Worker loss and duplicate jobs, capacity under target load, deployed TLS and tested independent restore with acknowledgment reconciliation|
|Retail pilot|Existing browser workflows and hardware simulator boundaries|Site-specific actual printer, scanner, drawer, scale, SDK and power/network tests, operator training and controlled pilot sign-off|

## Before a future implementation start

1. Record owner approval for Phase 14 and which foundation work may begin. Resolve D01 and the initial D11 runtime and schema choices in [open decisions](OPEN_DECISIONS.md).
2. Agree one revised contract per slice with denial, conflict, idempotency and rollback cases. Keep the Phase 12 YAML and original v1 fixtures as regression evidence. Identify decision owners before any dependent feature.
3. Use the [18-step plan](../architecture/BACKEND_DEVELOPMENT_ROADMAP.md). Prioritize one business, shop plus warehouse, two registered tills and the one-sale recovery test. Keep unapproved financial and offline behaviors disabled.

## Optional milestone instructions

The frontend is already committed at `127a01a` on the inspected main branch, following `557ea2b`. The initial frontend baseline `5bf1c51` remains an ancestor. There is no need to create an empty commit. Review before using these commands, and keep the documentation changes separate. Nothing below was run to create a commit or tag.

```sh
git status --short --branch
git log -3 --oneline
git show --stat 127a01a
git tag --list frontend-phase-12
```

For a **different checkout with actual reviewed pending frontend edits**, stage only the intended changes after running the frontend checks. Inspect both new files and the staged diff before committing. Skip this block for the already committed baseline.

```sh
git add --patch -- frontend/
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Complete reviewed Easy Inventory frontend acceptance"
```

After approval, if the name is unused and the intended milestone is the inspected frontend including stock fixes, an optional local annotated tag is

```sh
git tag -a frontend-phase-12 127a01a -m "Easy Inventory frontend with retail stock fixes"
git show --no-patch frontend-phase-12
```

For the earlier 120-test snapshot use `557ea2b` and a distinct tag name. Never move an existing milestone. Publishing is a separate decision.

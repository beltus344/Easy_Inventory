# Easy Inventory · Phase 13 architecture report

**30 December 2026 · Design complete for review. Implementation and release remain unapproved.**

One standalone business per installation, multiple branches, warehouses and tills, and a retail and supermarket pilot. Preserve the React application and EasyInventoryDB version 2. Use one Django modular monolith on PostgreSQL, with Redis and Celery for recoverable work. No SaaS provisioning. The [source comparison](REQUIREMENTS_RECONCILIATION.md) ties the archived [master](../architecture/PROJECT_MASTER.md), Word guide and eight diagrams to the actual frontend and Phase 11/12 evidence.

## Review package

|Area|Design outcome|
|---|---|
|System|[Architecture](../architecture/BACKEND_ARCHITECTURE.md) and [Django map](../architecture/DJANGO_APP_STRUCTURE.md). Twenty data-owning apps and one reports app. Common utilities and posting orchestration are model-free.|
|Model|[101 proposed tables](../database/DATA_DICTIONARY.md), 947 columns and [218 foreign keys](../database/erd/RELATIONSHIPS.md), including 32 independently unique links. [33 rendered ER diagrams and Mermaid sources](../database/erd/README.md) cover all tables and foreign keys. Each relationship links to a diagram.|
|Integrity|[Database architecture](../database/DATABASE_ARCHITECTURE.md), [constraints](../database/DATABASE_CONSTRAINTS.md), [indexes](../database/INDEXING_STRATEGY.md), [locks](../database/CONCURRENCY_CONTROL.md) and [migration strategy](../database/MIGRATION_STRATEGY.md). UUID commands, version checks, null-aware stock keys, protected history and commit-time checks.|
|Inventory|[Ledger](../database/INVENTORY_LEDGER_DESIGN.md) separates shop, warehouse, lot, serial and condition. A receipt changes stock once. Transfers balance both sites. Counts reject stale observations. No costing method chosen.|
|Money|[Posting design](../database/FINANCIAL_TRANSACTION_DESIGN.md) uses exact paise, explicit drawer custody, matched invoices, verified tenders, immutable snapshots, balanced journals and linked corrections. One primary sale issue is proposed for approval.|
|Offline|[Sync protocol](../architecture/OFFLINE_SYNC_DESIGN.md) preserves UUIDs, owner, reservations and frozen tenders. Same-key retries replay a stored result. Scoped changes use committed positions. Unresolved submissions stay protected.|
|Authentication|[Recommendation](../architecture/AUTHENTICATION_DESIGN.md) favors same-origin revocable sessions plus CSRF, restricted initial owner setup, eight scoped roles and separate offline terminal grants.|
|API|[Operation map](../api/API_DATABASE_MAPPING.md) and [contract review](../api/API_CONTRACT_REVIEW.md). Nine MSW client operations, five fixture operations and 81 v2 proposals. Missing or incomplete supplier invoice, count, enrollment, pull, review, verification, privacy, PDF, job and correction contracts. Separate v1 whole-workspace acknowledgment from v2 result.|
|Operations|[Server configuration](../architecture/BACKEND_ENVIRONMENT.md), [workers](../architecture/REDIS_CELERY_DESIGN.md), [Coolify design](../architecture/COOLIFY_DESIGN.md) and [hardware bridge](../architecture/HARDWARE_BRIDGE.md). Keep database and broker private, one scheduler, independent encrypted backups and measured restore.|
|Delivery|[Decision record](../architecture/ARCHITECTURE_DECISIONS.md), [13 open decisions](OPEN_DECISIONS.md), [18-step roadmap](../architecture/BACKEND_DEVELOPMENT_ROADMAP.md) and [readiness gates and milestone instructions](IMPLEMENTATION_READINESS.md).|

## Baseline and changes

Inspected main at `127a01a8d06a332c54e2c32a03027b686b4eebe8`, equal to the local origin/main reference. Initially clean with 258 tracked files. The 195-file `5bf1c51` baseline is preserved. The range from that commit through HEAD covers 115 files, +10,213 and −358 lines, including Phase 12 at `557ea2b` and subsequent stock/category/POS fixes. The Phase 12 report's 90 unit and 30 browser cases predate those additions.

Changes are documentation only in the root README and docs/architecture, docs/database, docs/api, docs/backend-handoff and docs/phase-13, plus the shared index. No frontend, dependency, test, environment, lockfile, schema, historical report or OpenAPI YAML changes. No Git commit, tag, push, service initialization, migration or deployment.

## Verification evidence

Default shell Node 26.0.0 and npm 12.2.2 were inspected. Node is below the repository minimum. The [26.0.0 release](https://nodejs.org/en/blog/release/v26.0.0) was Current. Checks used the existing [26.15.1 LTS pin](https://nodejs.org/en/blog/release/v26.15.1) with npm 11.21.3, matching [.nvmrc](../../.nvmrc) and [package engines](../../frontend/package.json). No system-wide runtime change. Commands ran from frontend unless indicated.

|Check|Observed result|
|---|---|
|npm run lint and npm run typecheck|Passed|
|npm run test|95 passed across 24 files|
|npm run build and node scripts/check-dist.mjs|Passed including production guard. PWA precached 44 entries, 1,449.90 KiB.|
|npm run check|Passed repeated typecheck, lint, unit and build gates|
|npm run e2e|42 Chrome tests passed in 4.4 minutes, **137 distinct automated tests** including unit/component suite|
|./node_modules/.bin/prettier --check src tests scripts *.ts|Passed|
|node scripts/check-contract.mjs with isolated validator dependencies|OpenAPI 3.0.3 validated, 70 paths, 95 operations, 23 v1 examples, 20 workspace collections. See [validator setup](../backend-handoff/INTEGRATION_PLAN.md).|
|Additional design checks|Three documented v2 examples passed Ajv shape checks. The frozen sample passed in-memory recovery and echo verification. Missing tender and duplicate recovery cases were rejected. These are separate from the 137 tests.|
|Documentation and Git|Verified local references, API operation coverage, dictionary relationships, rendered Mermaid and SVG files, historical master checksum and Git whitespace checks. Preserved the original file’s missing final newline for byte equivalence. No frontend diff.|

Warnings observed during the client gates were Node's experimental localStorage warning under Vitest, Rollup stripping misplaced pure annotations in Zod and the Playwright web server's NO_COLOR/FORCE_COLOR precedence. None caused a failing command. The temporary validators and Mermaid renderer were outside the project. No dependency upgrades.

## Sensitive data and limits

Checked tracked, non-ignored untracked and ignored workspace files for sensitive filenames, private-key markers, recognizable provider tokens, credential URLs, bearer strings and suspicious assignments. Tracked matches were synthetic contract/test values and demo auth in check-contract.mjs, Auth.tsx, mocks/fixtures/users.ts and env.test.ts. The added server template triggered a cross-line pattern on an empty secret setting. All template assignments are blank. Reviewed ignored matches from dependencies, compiled assets and test output. No project private credential was identified. Development, example, production and test environment files contain intended public configuration. Ignore probes covered private .env files, keys, dependencies, output and test artifacts. This is a pattern and source review of the working tree. It cannot rule out unknown formats, secret history, remote settings or externally managed keys.

Live risks remain simultaneous terminal posting, disputed offline sales, period closure, provider verification, authorization bypass, unapproved accounting and tax policy, hardware failure, browser loss and VPS recovery. Browser tests and contract shapes cannot establish these guarantees. **Stop at Phase 13 and obtain explicit approval before Phase 14.**

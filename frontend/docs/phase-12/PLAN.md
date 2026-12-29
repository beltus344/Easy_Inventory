# Phase 12 acceptance plan

Baseline on 29 December 2026 · main at `5bf1c51`, 195 tracked files, 63 unit/component tests, 18 Playwright tests, Dexie v2. Keep the original test assertions and compare the final changes against this commit.

|Order|Priority|Work and exit criteria|
|---|---|---|
|1|P0|Isolate changes on a local feature branch. Review tracked files, local history and ignored paths without disclosing credentials. Check LTS support, verify the pinned runtime and reproduce existing warnings.|
|2|P0|Characterize checkout, taxes, payments, returns, inventory and history with failing edge cases first. Repair demonstrated defects with integer paise, existing rounding and no speculative accounting policy.|
|3|P1|Add explicit domain schemas and TypeScript types at boundaries, retain legacy rows and offline queue compatibility. Verify invalid responses and transaction identity.|
|4|P1|Review retail features and cross-module gaps. Define a versioned OpenAPI proposal, migration steps, stale-write controls, conflicts, idempotency and transaction boundaries. Validate the specification independently.|
|5|P0|Run the full frontend checks on the pinned runtime, including all original workflows. Record evidence, remaining risks and business approvals in the acceptance report and handoff. Stop before Phase 13.|

The [full prompt](../../../docs/architecture/PHASE_12_MASTER_PROMPT.md) adds the following work to the initial sequence. Stage 2 covers purchase approval and partial receiving, line discounts and a weighed sale in integer base units. Stage 3 also covers the private installation wizard, catalog, barcode labels, imports and exports. Stage 4 includes role checks, print evidence, offline fault injection, performance on isolated large datasets, UX captures and the original requirement matrix. Stage 5 reconciles prior evidence with fresh tests. Prior configuration, baseline records and the existing [smoke checks](../../../docs/backend-handoff/FRONTEND_ACCEPTANCE.md) remain reference material.

Use isolated browser data and local tools. No implementation of server, database, broker, payment provider, biometric device or deployment is in scope.

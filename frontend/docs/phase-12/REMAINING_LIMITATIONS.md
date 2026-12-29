# Remaining limitations and approval gates

## Blocking real operations

1. **Identity and isolation.** Installation ownership, session and CSRF handling, role enforcement, cost and employee field privacy, site boundaries, terminal pairing and audit integrity need independent server controls. The current demo permits browser-local impersonation by design.
2. **Posting and recovery.** Require authoritative pricing, stock locking, immutable issue numbers, atomic journals, durable idempotent replay, conflict review, restore tests and multi-terminal authorization. A global workspace revision does not fence every stale form. Queue leases do not serialize concurrent editing of the same cart.
3. **Business policy.** Obtain approval for the [financial and stock register](../../../docs/backend-handoff/TRANSACTION_RULES.md). Real payments, partial refund allocation, statutory GST, settlement, period close, purchase cost layers and automated stock allocation remain outside acceptance.
4. **Continuity and privacy.** An already active register can sell offline. A cold reload requires session validation. Validate device loss, browser eviction, encrypted backups, clearance of sensitive caches, actual worker replacement and reconciliation of pending work before a rollout.
5. **Deployment and devices.** Test HTTPS, SPA and API isolation, proxy caching, browser storage, pairing, printed output, stable weights, drawer ambiguity and biometric event identity on the actual estate. No hosting, driver, bank, live payment or hardware acceptance has occurred.

## Quality work that remains

- Confirm service-level pagination and scoped aggregation, performance on constrained tills, very large imports, multiple devices and concurrent deliveries. Single-SKU purchase flows, one lot field and serial metadata do not cover advanced warehouse operations.
- Test HR editing, attendance mappings, repeated settings edits, accessible error paths, browser installation and cross-browser print variations. Validate PDF output with actual printers. The label encoder handles a restricted internal Code 39 alphabet only.
- Track the clean-install deprecation notices for ESLint and transitive glob, npm install-script policy, Rollup comments and Node test-runtime warnings. Plan dependency maintenance separately with a fresh locked build.
- Review the [industry matrix](INDUSTRY_FEATURE_MATRIX.md) before extending scope. No restaurant, cafe or hotel workflow was commissioned.

These limitations constrain production approval. Phase 12 ends with this handoff. Database architecture, Django and Phase 13 require explicit further approval.

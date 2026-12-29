# Phase 11 release limits

**Decision · Internal evaluation with synthetic data only.** C2 remains open. No Django service, live account, external payment provider, physical device or deployment has been created or tested. A production preview should stop at sign-in without the API.

## Decisions and data boundaries

- **Cash** · Existing shift-free invoicing is retained. Cash recorded without a matching drawer is explicitly outside the drawer. Decide whether operations should forbid that path and how to approve cash corrections, withdrawals and after-close exceptions. Legacy unassigned cash cannot be attached to a drawer from the balance alone.
- **Documents** · Only newly issued documents have complete snapshots of the information supplied. Missing historic seller, customer, logo and print details cannot be reconstructed safely. Browser copies and provisional references provide no statutory numbering, signing or tamper evidence.
- **Stock** · Current SKU cost is the existing estimate. Branches and their warehouses are distinct stock sites. Archive requires zero everywhere. Approve costing, period adjustments, inter-site controls and concurrent stock reservation before real operations.
- **Operators** · One installation and one terminal per browser profile and origin. Local IDs and role checks are convenience controls. An operator must return to their own account. A supervisor can release an expired lock for review and cannot transfer ownership. Define server-side handover for unavailable staff.
- **Offline** · Checkout needs a loaded session. A cold start needs online authentication. Local leases reduce duplicate sends, but a sleeping tab can outlive a lease. Same-profile tabs share a draft for a given operator, site and document mode. Avoid simultaneous editing of that draft. Different terminals cannot share reservations while disconnected. Backend deduplication and reconciliation remain mandatory.
- **Storage and recovery** · Passwords and biometric templates do not belong in the terminal database. Frozen invoices, carts, tender records and development fixtures can contain confidential data. Browser storage can be read or erased by someone with profile access. Storage persistence, quotas and eviction depend on the browser. The recovery file is unencrypted and restricted to the originating account, installation and terminal. A lost profile, unavailable site or invalid legacy record can require supervised recovery. There is no unattended or cross-device restore.
- **Interface** · Playwright covers Chromium at representative widths. Physical touch usage, scanner timing, actual printer margins, keyboard-only and assistive technology acceptance, Safari and Firefox need testing. The default mobile products view prioritizes identity, price, units and actions. Details holds secondary information. Large history tables and charts still use the in-memory workspace.
- **API and access** · The mock accepts client-computed rows, uses a global revision and retains a separate demo workspace locally. Freshness checks and basic response validation cannot replace domain validation, object permissions, transaction locking or audit retention. Stale forms may still need operator review. Proposed endpoints require agreement and implementation.

## Eight modules with remaining dependencies

|Module|Working frontend coverage|Still unavailable or unverified|
|---|---|---|
|Invoices|Issue-time snapshots, preview sizes, balances and document status|Final numbering, signed records, retention, statutory PDF and electronic invoicing|
|Payments|Scoped simulated collections and supplier payments, tender history, split and drawer reconciliation|Provider authorization, verification, settlement, chargebacks and bank matching|
|Returns and refunds|Full reversal with reason, original tenders and stock restoration, duplicate guard|Partial lines, prorated discounts and taxes, refund approval and provider reversal|
|GST|Per-line rounding, local and interstate split, output/input and net estimates|Eligibility, official rate validation, registration rules, filing and reconciliation|
|Accounting|Posting validation, illustrative double entry, expense, profit and trial totals|Opening balances, approved account policy, period locks, audit and independent financial verification|
|Biometric devices|Unique identifiers, employee mapping and simulated attendance|Real bridge, vendor protocol, time calibration, device health and physical acceptance|
|Audit logs|Read-only mock activity filter with actor and revision for successful mutations|Security events, failed attempts, append-only storage, retention and independent verification|
|Notifications|Scoped stock alerts with links, opt-out and session read state|Durable inbox, cross-device reads, delivery channels, retries and provider permissions|

Existing demo constraints include single-SKU purchase entries, full receipts and reversals, separate SKUs for variants and lots, and same-day attendance. Updated purchase fixture totals apply to newly seeded workspaces only. Existing records were preserved. Reconcile older data explicitly.

## Recommended next phase

Review the [integration proposal](BACKEND_INTEGRATION_READINESS.md) with operations and finance. Agree on access, receipt, drawer, stock, refund and recovery rules first. Once authorized, validate sessions and scoped catalog reads, then run a thin vertical integration test through a shift, checkout, collection, reversal and idempotent replay. Require independent financial review, hardware testing, privacy controls, load tests, recovery drills and deployment acceptance before live use.

### Additional audit follow-up

The session screen distinguishes an unavailable service from an unauthenticated response. Local storage can still fail before theme or identity startup. Malformed legacy JSON, basic CSV import, generic workspace mutation privileges and future branch-level field restrictions need further work. Catalog and report volumes have no production benchmark. The original package versions remain in place. Review dependency maintenance independently of functional stabilization.

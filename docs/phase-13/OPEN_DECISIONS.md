# Approval register

The application name, standalone model, single business, multiple sites and terminals, retained React and IndexedDB v2, retail priority and future Coolify containers are settled. The following choices remain open. Until approved, keep affected operations disabled for live use.

|ID and owner|Decision and evidence required|Gate|
|---|---|---|
|D01 · owner and engineering|Approve the proposed app boundaries, one shop per branch, warehouse association, shared party/catalog visibility and whether one primary sale issue suffices. Review separate regular, non-POS billing with terminal identity.|Before committing affected schema|
|D02 · finance|Choose costing and value sources, freight and landed costs, negative/late adjustments, transfers across registrations, return basis, zero-stock residual and opening valuation. Compare [alternatives](../database/INVENTORY_LEDGER_DESIGN.md).|Before inventory value or profit|
|D03 · accountant and tax adviser|Confirm GST registration scope, eligibility, rates and classifications, input credit, place of supply, exemptions, discounts, fraction/rounding level, notes, filing/export and dispatch requirements. Provide signed calculation fixtures.|Before authoritative tax or issuance|
|D04 · accountant and owner|Approve double-entry scope, chart, receipt clearing, bank and suspense mapping, credit terms, sale/purchase recognition timing, close/reopen, reversal and cash-flow categories. Tie opening balances.|Before financial postings|
|D05 · finance and operations|Approve number streams, branch/registration/year uniqueness, terminal reservation and exhaustion rules, unused gaps, provisional receipt wording, late sync, cancellation, signatures and copy retention.|Before final invoices, especially offline|
|D06 · operations|Choose offline quota or reconciliation, exposure cap, grace duration, shift closing with unresolved sales, staff handover, trusted clock, serial/expiry allocation and transit or partial transfers.|Before disconnected or inter-site pilot|
|D07 · finance and security|Set discount/override limits, coupon stacking, change and credit policy, supervisor threshold, partial returns, mixed-tender allocation, exchanges, unbilled supplier returns, after-close and outside-drawer settlement.|Before enabling each exception. C2 remains open.|
|D08 · payments owner|Choose authorized verification source, reference uniqueness, event authentication, reconciliation of ambiguous provider capture, chargebacks, pending funds and provider reversal behavior.|Before any electronic settlement claim|
|D09 · security and owner|Approve exact role actions, separation of duties, MFA and installer recovery, session and offline grant limits, local storage threat controls, privacy, retention, incident and key rotation procedures.|Before real identities or customer data|
|D10 · HR and privacy reviewer|Confirm need for salary terms, retention and visibility, shift rules, duplicate keys, time drift, privacy basis and approved biometric SDK. No raw biometric storage.|Before HR or physical device ingest|
|D11 · technical leads|Agree supported Python/Django/DRF/PostgreSQL versions, drivers and extensions, schema publication, v1 cutoff, pagination and conflict adapters, dated price precedence, import limits and migration rollback window.|Before affected implementation|
|D12 · operator|Measure existing VPS, backup capacity, acceptable RPO/RTO, independent storage, TLS and domain control, build environment, private monitoring and recovery responsibilities.|Before deployment approval|
|D13 · store lead|Choose supported POS OS and terminal security, bridge transport, peripherals, physical acceptance, local UPS/network resilience and loss-of-browser recovery.|Before physical store pilot|

Record the decision, approver, date, scope, example transactions and replacement tests with each change. Preserve superseded assumptions in the historical materials.

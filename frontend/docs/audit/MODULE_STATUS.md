# Easy Inventory | Module status

**29 December 2026 · 24 areas · 16 Functional Mock · 8 Partial · 0 Backend Integrated · 0 Not Started**

Functional Mock means a central workflow runs against local sample data and persists or recomputes its result. Partial means essential behavior is still a subset, a simulation of an external process, or a display with no authoritative lifecycle. Backend Integrated would require an exercised real service. Not Started would mean no substantive implementation. Counts describe areas, including several sharing the same records. They should never be read as percent complete.

**Observed** refers to isolated browser runs, **Tested** to passing repository assertions and **Source** to code inspection. Limits and proposed server dependencies are assessments. Resource names refer to the MSW workspace in `src/types/domain.ts`, read by `src/hooks/useData.tsx`. Except for offline register persistence, ordinary edits depend on a reachable service or its development substitute. Directory forms share `src/components/forms/Editor.tsx` and `src/components/shared/Directory.tsx`. No listed validation establishes server enforcement. Paths below start at `src/features/`. Finding IDs link conceptually to the [status report](PROJECT_STATUS_REPORT.md).

## 1. Dashboard · Functional Mock

- **Route and evidence.** `/dashboard` → `dashboard/Dashboard.tsx`. Observed today’s total rise by ₹1,181.50, units fall by two and both reverse after a return. Source shows permission-based panels, charts, recent records and scope controls.
- **Data and validation.** Workspace sales, payments, purchases, inventory, partners and finance data as permitted. Date and site controls filter derived values. No posting form.
- **Gaps and next step.** Two low and one empty SKU across sites were shown alongside 12 low or empty site rows in Inventory. These count different things. Label grain explicitly, separate branches from warehouses and reconcile estimated profit with finance. Agree on an authorized KPI and date-boundary contract.

## 2. Products · Functional Mock

- **Route and evidence.** `/products` → `products/Products.tsx`. Tested create/edit persistence. Observed search, detail, branch quantities and archive. Source includes restore, category, variant, image, price tiers, batch, expiry and simple CSV import.
- **Data and validation.** Products, categories, stock and locations. Required name, SKU, unit and numeric fields, selectable tax rates, duplicate SKU/nonempty barcode checks in MSW. A blank submit focused Name.
- **Gaps and next step.** H2 affects stock visibility. Parent, category and subcategory relationships lack comprehensive consistency checks. Import splits six fields on commas and the display export is a different schema. Require safe archive rules, a round-trip import format, server uniqueness and separate lot records.

## 3. Categories · Functional Mock

- **Route and evidence.** `/categories` → `categories/Categories.tsx`. Observed adding Audit goods. Source supports detail and editing of categories and subcategories.
- **Data and validation.** Categories and product references. Name required. Subcategories require a different parent, selected from top-level categories.
- **Gaps and next step.** No verified duplicate or dependent-child protection when changing type. Add server integrity constraints and a guided reassignment flow.

## 4. Inventory · Functional Mock

- **Route and evidence.** `/inventory` → `inventory/Inventory.tsx` and `stock.ts`. Observed a three-unit transfer with paired movements and stock deduction/restoration around a sale. Source includes adjustments, audit, movements, threshold and expiry views.
- **Data and validation.** Products, stock by location/product, transfers, movements and sites. Checks include destination, quantity and insufficient balances.
- **Gaps and next step.** H2. Manager requested and approved the same transfer. The seed has historical sales but no stock movements. Define approval policy, opening balances, transactional stock and movement services, and actual lot allocation.

## 5. Warehouses · Functional Mock

- **Route and evidence.** `/warehouses` → `branches/Branches.tsx` with warehouse mode. Observed adding a warehouse and changing an existing warehouse balance from 24 to 27. Source shows stock detail.
- **Data and validation.** Warehouses, branches, products and stock. Branch, name, city and state required. Address and GSTIN optional with format checking.
- **Gaps and next step.** No bin, capacity or independent warehouse access model. Warehouse reports compare names, so collisions can misclassify a site. Use stable IDs and enforce server location membership.

## 6. Branches · Functional Mock

- **Route and evidence.** `/branches` → `branches/Branches.tsx`. Observed new branch accepted. Existing branch balance fell from 24 to 21 on transfer. Source includes stock detail and editing.
- **Data and validation.** Branches, products and stock. Name, city and state required. Optional GSTIN uses shared format checks.
- **Gaps and next step.** Selecting all locations can lead a posting form to default to the first branch. Workspace edits reorder rows. Pin a terminal location explicitly and validate branch permissions, identity and tax registration on the server.

## 7. Purchases · Functional Mock

- **Route and evidence.** `/purchases` → `purchases/Purchases.tsx` and `logic.ts`. Tested order, receipt and supplier payment. Source supports immediate purchase invoices and full reversal.
- **Data and validation.** Purchases, products, suppliers, locations, payments, movements and stock. Unique reference in the client, positive quantity, nonnegative monetary input, GST choice, receipt status and duplicate return checks.
- **Gaps and next step.** One SKU per document. Receipt transforms an order into an invoice. Sample quantity 2 × 48,650 paise yields a stored total of 97,300 beside tax of 4,865. New logic would include tax for 102,165. Rebuild fixtures from consistent posting rules. Add server order lines, partial receipts, returns and payable allocation.

## 8. Suppliers · Functional Mock

- **Route and evidence.** `/suppliers` → `customers/Partners.tsx` in supplier mode and `payments/Ledger.tsx`. Observed adding a supplier. Tested settlement through purchasing. Source shows balances, invoice and payment history.
- **Data and validation.** Suppliers, received purchases and payments. Name and telephone required, optional email and GSTIN format checks. Settlement is bounded by absolute due.
- **Gaps and next step.** Local balances inherit purchase inconsistencies, aggregated across sites. Add duplicate identity detection, explicit scope, server payable statements and linked adjustments.

## 9. Customers · Functional Mock

- **Route and evidence.** `/customers` → `customers/Partners.tsx`. Observed customer creation and a credit sale followed by collection. Source offers retail/wholesale pricing, additional discounts and ledgers.
- **Data and validation.** Customers, sales and payments. Shared contact checks, discount cap and settlement bounds.
- **Gaps and next step.** C1 affects collections. The shared ledger calls the customer table “Purchase history”. No enforceable credit limit or overdue policy. Add scoped receivables, identity reconciliation, customer-specific labels and controlled collections.

## 10. POS · Functional Mock

- **Route and evidence.** `/pos` → `pos/Terminal.tsx`, `Basket.tsx`, `Shift.tsx` and `useCart.ts`. Observed exact barcode and text selection, quantity, discounts, hold/resume, reload, cash, UPI, card, credit, checkout, preview and offline replay. Tested split tender. All payments are simulations.
- **Data and validation.** Active products, settings, customers, site stock, shifts and Dexie carts/queue. Checks for an open register shift, positive whole quantities, stock, coupon, aggregate discount, customer for credit and split bounds.
- **Gaps and next step.** C1, H3 and H4. A partial barcode can add an arbitrary first match. Hardware tests are local simulations. Add exact scan semantics, drawer reconciliation, server posting/replay, duplicate protection and mobile checkout controls.

## 11. Sales · Functional Mock

- **Route and evidence.** `/sales` → `billing/Billing.tsx` with history mode and `sales/transactions.ts`. Observed a synced receipt, payment, preview and full return. Source filters documents using `isSale`, including notes and refunds.
- **Data and validation.** Sales, customers, payments and site selection. Shares invoice form, due checks and reversal eligibility.
- **Gaps and next step.** History uses billing permission for actions. Separate custom sales and billing grants can disagree. Provide scoped server history with consistent action permissions and linked immutable originals, settlements and returns.

## 12. Billing · Functional Mock

- **Route and evidence.** `/billing` → `billing/Billing.tsx` and invoice mode of Terminal. Observed the same sale ID in Billing and Sales. Tested invoice hold, checkout and return. Source includes documents, payments and returns tabs.
- **Data and validation.** Same workspace as Sales, with estimates included. Cart and monetary checks are shared. Invoice mode permits checkout without a POS shift.
- **Gaps and next step.** C1. Define when a billing desk can handle cash and require explicit drawer attribution. Add server document state transitions and role checks.

## 13. Invoices · Partial

- **Route and evidence.** Create invoice and Preview inside `/billing` and `/sales`, receipt after `/pos`. `billing/Preview.tsx` and `print.css`. Tested preview sizes. Source lists GST and normal invoices, quotations, proformas, credit and debit notes and receipts.
- **Data and validation.** Sales rows hold serialized lines. Settings and partner/site lookups supply print data. Notes require a customer. Estimates do not post tender or stock.
- **Gaps and next step.** H1. A business rename changed an old receipt. Prefix plus eight UUID characters is provisional. No tested authoritative numbering, quote conversion, frozen identity or physical print quality. Issue immutable server documents and verify reprints on supported media.

## 14. Payments · Partial

- **Route and evidence.** POS tender, Billing and Sales payment tabs, Purchases and partner ledgers. `payments/Ledger.tsx`. Observed separate simulated UPI and card rows, on-account balance and cash collection. Tested split sale. No funds moved.
- **Data and validation.** Payment rows refer to a document. Split is cash plus UPI or card, with cash strictly between zero and total. Collections/refunds use the signed balance.
- **Gaps and next step.** C1. A cash collection cleared debt without increasing expected drawer cash. No processor status, reversals protocol or reconciliation feed. Add actor, drawer, allocation, idempotency and provider reconciliation where applicable.

## 15. Returns and refunds · Partial

- **Route and evidence.** Returns in `/sales` and `/billing` plus purchase returns in `/purchases`. Observed one full return restore two units, reverse payment and restore sales totals. Source shows purchase reversal.
- **Data and validation.** Reversal rows use `original`. Prevents repeated full returns and invalid document types. Purchase stock must remain available.
- **Gaps and next step.** No line-by-line quantities, inspection, reason or approval workflow. A refund can have no current drawer. Credit notes do not perform the same stock reversal. Add linked, quantity-limited server returns, settlement policy and explicit stock disposition.

## 16. GST · Partial

- **Route and evidence.** Product and purchase inputs, POS, Billing, invoice preview, Settings and Reports. `taxation/calculation.ts`. Observed ₹56.26 split equally on one local sale. Source supports inclusive/exclusive pricing, local split and interstate IGST.
- **Data and validation.** Product rate, cart mode/region, lines, settings and purchase tax. Integer paise, rounded line tax, aggregate discount cap and optional GSTIN format checks. Normal invoices force zero GST.
- **Gaps and next step.** Fixed rate lists, manually chosen region and illustrative input/output reports. No independent determination of applicability, filing or tax validation. Have a domain expert approve tax rules and rounding fixtures before authoritative server calculation.

## 17. Accounting · Partial

- **Route and evidence.** `/accounting` → `accounting/Accounting.tsx` and `ledger.ts`. Observed saving a ₹10.25 cash expense. Manager had no create-entry button. Source derives journals, balances, financial summaries and account views.
- **Data and validation.** Accounts, entries, sales, payments and purchases. Positive amount, distinct debit and credit, bank accounts restricted to assets.
- **Gaps and next step.** Hardcoded account IDs, no complete opening stock or movement posting, no period locks, incomplete bank mapping. Add a server journal, opening balances, controlled corrections and tie-out tests against dashboard, tax and stock.

## 18. Employees · Functional Mock

- **Route and evidence.** `/employees` → `employees/Employees.tsx`. Observed creating a worker and using their device mapping. Source shows staff roles, status and attendance history.
- **Data and validation.** Employees, devices and attendance. Required profile fields, email validity and duplicate email check. Role and status selected from fixed options.
- **Gaps and next step.** Adding staff does not provision a login. The role selector offers privileged roles to staff editors. Separate profile maintenance from permission assignment, with server-controlled identity and role hierarchy.

## 19. Attendance · Functional Mock

- **Route and evidence.** `/attendance` and `/me` → `attendance/Attendance.tsx` and `time.ts`. Tested employee self-service. Observed a mapped scan logged as simulated and Late. Source computes hours and early departures.
- **Data and validation.** Employees, sites, attendance and devices. Active staff only, one open/closed pair per day, no negative duration.
- **Gaps and next step.** Fixed 09:00–18:00 schedule, client clock, no overnight or multi-shift corrections. Require authoritative timestamped events, per-user write policy and configurable schedules.

## 20. Biometric devices · Partial

- **Route and evidence.** Devices and Simulate scan in `/attendance`, mapping in `/employees` and hardware controls in `/settings`. Observed a test sensor event. No physical or biometric identification was performed.
- **Data and validation.** Device name, serial and site required. Staff mapping enables the simulation. Device last-event status and attendance change together.
- **Gaps and next step.** Manual records and a local event generator only. No verified serial uniqueness, live bridge, enrollment or replay handling. Define server device identity and event deduplication before hardware evaluation.

## 21. Reports · Functional Mock

- **Route and evidence.** `/reports` → `reports/Reports.tsx`. Observed role-dependent options and stock valuation. Source includes Sales, GST, Customers, Cashiers, Purchases, Suppliers, Inventory, Stock valuation, Warehouses, Expenses, Financial and Attendance, plus table export.
- **Data and validation.** Workspace projections by grant, site and date. Two stock views are current snapshots. No independent period-close check.
- **Gaps and next step.** H2. Inventory Manager only saw inventory-related options because purchase reports require billing too. Some totals depend on permissions and the illustrative ledger. Specify scoped report access, historical valuation and server aggregation with control totals.

## 22. Settings · Functional Mock

- **Route and evidence.** `/settings` → `settings/Settings.tsx`, `Roles.tsx` and `Hardware.tsx`. Observed business changes, manual synchronization and a JSON download. Tested permission customization and simulated scale. Source includes printing, tax, coupon, theme, alerts, users and location links.
- **Data and validation.** Settings row, browser theme preference, employees and audit rows. Required fields, numeric bounds, format checks and enumerated selections.
- **Gaps and next step.** No credential provisioning or restore. Snapshot excludes queue state and contains personal data. Add versioned server configuration, role dependency checks, protected exports and tested backup/recovery.

## 23. Audit logs · Partial

- **Route and evidence.** Audit log under `/settings` and separate inventory movements. Observed ten audit rows in the directory run and transfer actions attributed to the manager.
- **Data and validation.** `src/mocks/handlers/data.ts` appends action, date, timestamp, actor and changed IDs on successful commits. No dedicated input form. Descriptions come from client actions.
- **Gaps and next step.** Mutable workspace rows, no guaranteed before/after, immutable actor ID, failed-access events or independent retention. Mint protected audit events at the server transaction boundary and restrict exports.

## 24. Notifications · Partial

- **Route and evidence.** Header in `src/layouts/DashboardLayout.tsx`, Notifications in `/settings`, toasts and synchronization indicators. Source computes low-stock notices, online status and transient feedback.
- **Data and validation.** Product thresholds and stock with an On/Off preference. No message-composition form.
- **Gaps and next step.** Three low-stock items at most in the header, no durable inbox, read state, delivery or escalation. Link to the full filtered list, show meaningful sync failures and add server events only when persistent delivery is needed.

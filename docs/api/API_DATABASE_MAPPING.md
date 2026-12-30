# API to database map

[Phase 12 OpenAPI](../backend-handoff/API_SPECIFICATION.yaml) has 70 paths and 95 operations. Operation IDs, request and response component names, parameter references, security and status groups come from that file. **Owners, grants, restrictions and transaction codes are Phase 13 proposals**. No server exists. See [gaps and migration](API_CONTRACT_REVIEW.md).

## Reading a row

- Prefix /api. Body components joined by + use allOf. Other names reference OpenAPI parameters. List expands to Page, Limit, Sort, Search, Location, From, To, Cursor, Status, Branch and Warehouse. Scope filters only narrow an authorized queryset. Enforce allowlisted sort columns with UUID tie-breaker, 25 default and 100 maximum page size. Return the indicated response component. Observe 409 Conflict and default Error where declared. Public means unauthenticated with abuse controls. All other operations require a valid session, even for initial setup via the restricted bootstrap flow.
- CSRF is X-CSRFToken on unsafe methods, including login. IK is Idempotency-Key equal to commandId or the sync id. Version means required If-Match, enforced before edits with a new key. Reject ambiguous command versions. All authenticated operations require live actor and object checks. Proposed grants describe individual actions. Module permissions alone cannot authorize them.
- **U** self or identity proof, **I** installation administration or explicitly granted central read, **G** shared master with scoped projections, **B** authorized branch and assigned subjects, **W** branch plus separately granted warehouse when applicable, **T** W plus registered terminal, original operator and appropriate drawer, **X** W at both ends, **D** intersection of underlying source scopes. Require parent scope and creation privilege for new objects. Apply T to every drawer leg and check terminal pairing whenever supplied. Validate foreign IDs against the same scope before mutation.
- **R** safe bounded read or pure preview, no durable replay key. **A** atomic authentication or session mutation with throttle and audit, no automatic credential retry. **F** fixture only, no production write translation. **M** one atomic master or state transition. **L** one ledger/settlement posting. **P** one business posting. **X** replay-safe offline checkout including submission and original outcome. M/L/P/X use durable command, audit_event, one command_result or sync_conflict, feed entries on relevant changes and any job intent. In v1 only sync supplies IK. MSW provides no PostgreSQL guarantees.
- Main tables show direct ownership. L adds journal, journal_line and period for book effects. P adds document, document_line, discount, tax_fact, number_series and snapshot for issues, stock_move, stock_balance and valuation for stock, payment, allocation, refund, cash_movement and payment_verification for applicable tenders, and L for financial effects. X includes P. Nonposting estimates suppress money and stock effects. See [exact boundaries](../database/FINANCIAL_TRANSACTION_DESIGN.md). Authentication always depends on accounts and access grants.

## Workspace map

The placeholder fixture resource and batch operations use these 20 collections. revision is a mock workspace concurrency token. User identity stays outside the workspace. No global revision or generic writable row table is proposed.

|Collections|Projection owners and inputs|
|---|---|
|products, categories|catalog product, sku, barcode, unit, price, category and brand|
|stock, movements, transfers|inventory stock_balance, stock_move, transfer and transfer_item|
|warehouses, branches|business warehouse, site and branch|
|suppliers, customers|parties supplier, customer, party and party_address|
|purchases|purchasing purchase_order, order_line, approval, goods_receipt and receipt_line plus matching supplier_invoice and receipt_match|
|payments, sales, shifts|payments payment and allocation, sales sale and goods_return, billing document and snapshot, pos pos_shift and cash_movement|
|accounts, entries|accounting account, journal and journal_line|
|employees, devices, attendance|people employee and employment, devices device and employee_device, attendance punch and workday|
|settings, audit|business installation and business_settings, operations system_setting and audit audit_event|

## MSW client

|Operation under /api|Owner and main tables|Body and parameters|Success|Access, proposed grant and scope|Check|Transaction|
|---|---|---|---|---|---|---|
|`GET /v1/auth/session/`<br>getV1AuthSession|accounts<br>app_user, login_session, user_role, role_permission|—|200 User|Session<br>self · U|Epoch, refresh entitlements|R|
|`POST /v1/auth/login/`<br>postV1AuthLogin|accounts<br>app_user, login_event, login_session|LoginInput<br>CSRF|200 User|Public<br>login · U|Active user, rotate cookie|A|
|`POST /v1/auth/logout/`<br>postV1AuthLogout|accounts<br>login_session, login_event|LogoutInput<br>CSRF|200 Ok|Session<br>self · U|Revoke current session|A|
|`POST /v1/auth/forgot/`<br>postV1AuthForgot|accounts<br>app_user, login_event, job|ForgotInput<br>CSRF|200 ForgotResult|Public<br>reset.request · U|Uniform reply, throttle delivery|A|
|`POST /v1/auth/reset/`<br>postV1AuthReset|accounts<br>app_user, login_event, login_session|ResetInput<br>CSRF|200 Ok|Public<br>reset.consume · U|Expiry, single use, invalidate sessions|A|
|`POST /v1/auth/change/`<br>postV1AuthChange|accounts<br>app_user, login_event, login_session|ChangeInput<br>CSRF|200 Ok|Session<br>self.change · U|Check old secret, rotate epoch|A|
|`GET /v1/workspace/`<br>getV1Workspace|reports<br>workspace map|—|200 Workspace|Session<br>modules.read · D|Filter each collection, check revision|R|
|`POST /v1/workspace/`<br>postV1Workspace|reports<br>workspace map|Batch<br>CSRF|200 Workspace|Session<br>batch.retire · D|Filter each collection, check revision|F|
|`POST /v1/sync/`<br>postV1Sync|synchronization<br>sync_submission, command_result, sale, payment, stock_move|SyncRequest<br>CSRF, IK|200 Acknowledgment|Session<br>sync.push · T|Exact frozen v1 rows and owner|X|

## MSW fixture

|Operation under /api|Owner and main tables|Body and parameters|Success|Access, proposed grant and scope|Check|Transaction|
|---|---|---|---|---|---|---|
|`GET /v1/{resource}/`<br>getV1Resource|reports<br>workspace map|Resource, Page, Limit, Sort, Search, Location|200 MockPage|Session<br>module.read · D|Allowlist resource, fields and ID|R|
|`POST /v1/{resource}/`<br>postV1Resource|reports<br>workspace map|RowInput<br>Resource, CSRF|200 Workspace|Session<br>fixture.only · D|Allowlist resource, fields and ID|F|
|`PATCH /v1/{resource}/{id}/`<br>patchV1ResourceId|reports<br>workspace map|RowInput<br>Resource, id, CSRF|200 Workspace|Session<br>fixture.only · D|Allowlist resource, fields and ID|F|
|`DELETE /v1/{resource}/{id}/`<br>deleteV1ResourceId|reports<br>workspace map|Resource, id, CSRF|200 Workspace|Session<br>fixture.only · D|Allowlist resource, fields and ID|F|
|`GET /v1/{resource}/{id}/`<br>getV1ResourceId|reports<br>workspace map|Resource, id|200 Row|Session<br>module.read · D|Allowlist resource, fields and ID|R|

## proposed

|Operation under /api|Owner and main tables|Body and parameters|Success|Access, proposed grant and scope|Check|Transaction|
|---|---|---|---|---|---|---|
|`GET /v2/users/`<br>getV2Users|accounts<br>app_user, user_role, employee, branch_access, warehouse_access|List|200 MembershipPage|Session<br>users.read · B|Unique email, assigned employee, delegation|R|
|`POST /v2/users/`<br>postV2Users|accounts<br>app_user, user_role, employee, branch_access, warehouse_access|Command + Membership<br>CSRF, IK|201 Outcome|Session<br>users.manage · B|Unique email, assigned employee, delegation|M|
|`GET /v2/products/`<br>getV2Products|catalog<br>product, sku, unit, barcode, price, tax_class|List|200 ProductPage|Session<br>products.read · G|Unique SKU and codes, hide cost, validate units|R|
|`POST /v2/products/`<br>postV2Products|catalog<br>product, sku, unit, barcode, price, tax_class|Command + Product<br>CSRF, IK|201 Outcome|Session<br>products.write · G|Unique SKU and codes, hide cost, validate units|M|
|`GET /v2/categories/`<br>getV2Categories|catalog<br>category|List|200 CategoryPage|Session<br>categories.read · G|Active parent, no cycles, sibling names|R|
|`POST /v2/categories/`<br>postV2Categories|catalog<br>category|Command + Category<br>CSRF, IK|201 Outcome|Session<br>categories.write · G|Active parent, no cycles, sibling names|M|
|`GET /v2/branches/`<br>getV2Branches|business<br>branch, registration, site|List|200 LocationPage|Session<br>branches.read · B|Parent installation and state|R|
|`POST /v2/branches/`<br>postV2Branches|business<br>branch, registration, site|Command + Location<br>CSRF, IK|201 Outcome|Session<br>branches.manage · B|Parent installation and state|M|
|`GET /v2/warehouses/`<br>getV2Warehouses|business<br>warehouse, site, branch|List|200 WarehousePage|Session<br>warehouses.read · W|Parent branch, immutable site after use|R|
|`POST /v2/warehouses/`<br>postV2Warehouses|business<br>warehouse, site, branch|Command + Warehouse<br>CSRF, IK|201 Outcome|Session<br>warehouses.manage · W|Parent branch, immutable site after use|M|
|`GET /v2/suppliers/`<br>getV2Suppliers|parties<br>supplier, party, party_address|List|200 PartnerPage|Session<br>suppliers.read · G|Identity and GST details, scope history|R|
|`POST /v2/suppliers/`<br>postV2Suppliers|parties<br>supplier, party, party_address|Command + Partner<br>CSRF, IK|201 Outcome|Session<br>suppliers.write · G|Identity and GST details, scope history|M|
|`GET /v2/customers/`<br>getV2Customers|parties<br>customer, party, party_address, price_list|List|200 PartnerPage|Session<br>customers.read · G|Contact, credit and pricing delegation|R|
|`POST /v2/customers/`<br>postV2Customers|parties<br>customer, party, party_address, price_list|Command + Partner<br>CSRF, IK|201 Outcome|Session<br>customers.write · G|Contact, credit and pricing delegation|M|
|`GET /v2/purchases/`<br>getV2Purchases|purchasing<br>purchase_order, order_line, supplier, sku|List|200 PurchasePage|Session<br>purchases.read · W|Supplier reference, base units, tax terms|R|
|`POST /v2/purchases/`<br>postV2Purchases|purchasing<br>purchase_order, order_line, supplier, sku|Command + Purchase<br>CSRF, IK|201 Outcome|Session<br>purchases.submit · W|Supplier reference, base units, tax terms|M|
|`GET /v2/employees/`<br>getV2Employees|people<br>employee, employment, department, designation|List|200 EmployeePage|Session<br>people.read · B|Dates, user match, omit pay|R|
|`POST /v2/employees/`<br>postV2Employees|people<br>employee, employment, department, designation|Command + Employee<br>CSRF, IK|201 Outcome|Session<br>people.manage · B|Dates, user match, omit pay|M|
|`GET /v2/attendance/devices/`<br>getV2AttendanceDevices|devices<br>device, device_config, site|List|200 DevicePage|Session<br>device.read · W|Serial, paired site, approved model|R|
|`POST /v2/attendance/devices/`<br>postV2AttendanceDevices|devices<br>device, device_config, site|Command + Device<br>CSRF, IK|201 Outcome|Session<br>device.manage · W|Serial, paired site, approved model|M|
|`GET /v2/returns/`<br>getV2Returns|sales<br>goods_return, return_item, document, payment, refund|List|200 ReturnPage|Session<br>returns.read · W|Original issue, full quantity, disposition, approval|R|
|`POST /v2/returns/`<br>postV2Returns|sales<br>goods_return, return_item, document, payment, refund|Command + Return<br>CSRF, IK|200 Outcome|Session<br>sale.return · W|Original issue, full quantity, disposition, approval|P|
|`GET /v2/roles/`<br>getV2Roles|accounts<br>role, role_permission|List|200 RolePage|Session<br>roles.read · I|Only delegable roles|R|
|`GET /v2/permissions/`<br>getV2Permissions|accounts<br>permission|List|200 PermissionPage|Session<br>grants.read · I|Action allowlist|R|
|`GET /v2/inventory/balances/`<br>getV2InventoryBalances|inventory<br>stock_balance, lot, serial|List|200 BalancePage|Session<br>stock.read · W|SKU, condition and site|R|
|`GET /v2/inventory/movements/`<br>getV2InventoryMovements|inventory<br>stock_move, stock_balance|List|200 MovementPage|Session<br>movement.read · W|Bound dates, redact cost|R|
|`GET /v2/shifts/`<br>getV2Shifts|pos<br>pos_shift, cash_movement|List|200 ShiftPage|Session<br>shift.read · T|Own drawer or supervisor|R|
|`GET /v2/payments/`<br>getV2Payments|payments<br>payment, allocation, refund, payment_verification|List|200 LedgerPaymentPage|Session<br>payment.read · W|Mask references|R|
|`GET /v2/sales/`<br>getV2Sales|sales<br>sale, document, document_line|List|200 SalePage|Session<br>sales.read · W|Own till or wider grant|R|
|`GET /v2/invoices/`<br>getV2Invoices|billing<br>document, document_line, snapshot, tax_fact, allocation|List|200 InvoicePage|Session<br>billing.read · W|Reprint permission and snapshot version|R|
|`GET /v2/accounting/accounts/`<br>getV2AccountingAccounts|accounting<br>account, cash_account|List|200 AccountPage|Session<br>accounts.read · I|Mask bank references|R|
|`GET /v2/accounting/ledger/`<br>getV2AccountingLedger|accounting<br>journal, journal_line, account|List|200 LedgerEntryPage|Session<br>ledger.read · W|Closed and open cutoffs, restrict central entries|R|
|`GET /v2/accounting/trial-balance/`<br>getV2AccountingTrialbalance|accounting<br>journal, journal_line, account, period|List|200 TrialBalancePage|Session<br>trial.read · W|Same scope both sides|R|
|`GET /v2/attendance/`<br>getV2Attendance|attendance<br>punch, workday, work_shift|List|200 WorkdayPage|Session<br>attendance.read · B|Employment on date, self exception only|R|
|`GET /v2/reports/{kind}/`<br>getV2ReportsKind|reports<br>document, stock_move, journal_line, payment, workday|kind, List|200 ReportResultPage|Session<br>reports.read · D|Allowlisted kind plus all source grants|R|
|`GET /v2/audit/`<br>getV2Audit|audit<br>audit_event, login_event|List|200 AuditEventPage|Session<br>audit.read · D|Limited targets, redact diffs|R|
|`GET /v2/notifications/`<br>getV2Notifications|operations<br>notification|List|200 NotificationPage|Session<br>inbox.read · U|Owner plus source access|R|
|`POST /v2/installation/complete/`<br>postV2InstallationComplete|business<br>installation, business_settings, branch, site, warehouse, terminal, app_user, fiscal_year|Command + Installation<br>CSRF, IK|200 Outcome|Session<br>setup.complete · I|One-time authenticated bootstrap owner|M|
|`POST /v2/roles/{id}/grants/`<br>postV2RolesIdGrants|accounts<br>role, role_permission, permission, user_role|Command + Grants<br>id, CSRF, IK|200 Outcome|Session<br>roles.grant · I|Delegation ceiling, no location grants here|M|
|`POST /v2/products/{id}/archive/`<br>postV2ProductsIdArchive|catalog<br>sku, product, stock_balance, transfer, order_line|Command + Decision<br>id, CSRF, IK|200 Outcome|Session<br>products.archive · I|All-site zero and no pending obligations|M|
|`POST /v2/inventory/adjustments/`<br>postV2InventoryAdjustments|inventory<br>adjustment, adjustment_item, stock_balance|Command + Adjustment<br>CSRF, IK|200 Outcome|Session<br>stock.adjust · W|Expected bucket version and authorized final count|P|
|`POST /v2/inventory/transfers/`<br>postV2InventoryTransfers|inventory<br>transfer, transfer_item, stock_balance|Command + Transfer<br>CSRF, IK|200 Outcome|Session<br>transfer.request · X|Different sites, source version and quantity|M|
|`POST /v2/inventory/transfers/{id}/approve/`<br>postV2InventoryTransfersIdApprove|inventory<br>transfer, transfer_item, stock_balance|Command + Decision<br>id, CSRF, IK|200 Outcome|Session<br>transfer.approve · X|Pending, both rights, paired legs|P|
|`POST /v2/purchases/{id}/approve/`<br>postV2PurchasesIdApprove|purchasing<br>purchase_order, approval, order_line|Command + Decision<br>id, CSRF, IK|200 Outcome|Session<br>purchase.approve · W|Submitted version, independent actor|M|
|`POST /v2/purchases/{id}/receive/`<br>postV2PurchasesIdReceive|purchasing<br>purchase_order, goods_receipt, receipt_line, order_line|Command + Delivery<br>id, CSRF, IK|200 Outcome|Session<br>purchase.receive · W|Remaining units, lot and delivery key|P|
|`POST /v2/purchases/{id}/return/`<br>postV2PurchasesIdReturn|sales<br>supplier_invoice, receipt_match, goods_return, return_item|Command + Return<br>id, CSRF, IK|200 Outcome|Session<br>purchase.return · W|Match PO and bill, cap units and credit|P|
|`POST /v2/pos/checkout/`<br>postV2PosCheckout|pos<br>pos_shift, cart, sale, customer, payment, cash_movement|Command + Checkout<br>CSRF, IK|200 Outcome|Session<br>pos.checkout · T|Shift, sale kind, prices, tax and funds|P|
|`POST /v2/shifts/open/`<br>postV2ShiftsOpen|pos<br>pos_shift, terminal_site|Command + OpenShift<br>CSRF, IK|200 Outcome|Session<br>shift.open · T|Unique open drawer and valid float|M|
|`POST /v2/shifts/{id}/movements/`<br>postV2ShiftsIdMovements|pos<br>pos_shift, cash_movement, cash_account|Command + CashEvent<br>id, CSRF, IK|200 Outcome|Session<br>cash.move · T|Open, reason and sufficient cash|M|
|`POST /v2/shifts/{id}/close/`<br>postV2ShiftsIdClose|pos<br>pos_shift, cash_movement|Command + CloseShift<br>id, CSRF, IK|200 Outcome|Session<br>shift.close · T|Pending check, closing count and variance|M|
|`POST /v2/payments/collect/`<br>postV2PaymentsCollect|payments<br>payment, allocation, cash_movement, payment_verification, document|Command + Payment<br>CSRF, IK|200 Outcome|Session<br>payment.collect · W|Receivable, evidence, drawer or outside|L|
|`POST /v2/payments/disburse/`<br>postV2PaymentsDisburse|payments<br>payment, allocation, cash_movement, payment_verification, document|Command + Payment<br>CSRF, IK|200 Outcome|Session<br>payment.disburse · W|Payable, evidence and payout authority|L|
|`POST /v2/invoices/issue/`<br>postV2InvoicesIssue|billing<br>document, document_line, snapshot, discount, tax_fact|Command + Checkout<br>CSRF, IK|200 Outcome|Session<br>billing.issue · W|Distinguish nonposting, block duplicate sale|P|
|`POST /v2/gst/preview/`<br>postV2GstPreview|taxation<br>tax_policy, tax_rate, tax_class, price|Checkout<br>CSRF|200 TaxSummary|Session<br>tax.preview · W|Recompute only, no number|R|
|`POST /v2/accounting/journals/`<br>postV2AccountingJournals|accounting<br>journal, journal_line, account, period|Command + Journal<br>CSRF, IK|200 Outcome|Session<br>journal.post · W|Balanced, open and authorized accounts|L|
|`POST /v2/attendance/events/`<br>postV2AttendanceEvents|attendance<br>punch, employee_device, employee|Command + Attendance<br>CSRF, IK|200 Outcome|Session<br>attendance.punch · W|Trusted source, event identity, mapping and time|M|
|`POST /v2/notifications/{id}/read/`<br>postV2NotificationsIdRead|operations<br>notification|Command + Decision<br>id, CSRF, IK|200 Outcome|Session<br>inbox.read · U|Mark once for owner|M|
|`POST /v2/sync/`<br>postV2Sync|synchronization<br>terminal_grant, sync_submission, command_result, sync_conflict, sale, payment|SyncCommand<br>CSRF, IK|200 SyncResult|Session<br>sync.push · T|Actor, cart, tender, stock and grant|X|
|`GET /v2/sync/{commandId}/`<br>getV2SyncCommandId|synchronization<br>command_result, sync_submission, sync_conflict|commandId|200 SyncResult|Session<br>sync.status · T|Exact authorized owner, historic result|R|
|`GET /v2/gst/summary/`<br>getV2GstSummary|taxation<br>registration, document, document_line, tax_fact|From, To, Location|200 TaxSummary|Session<br>tax.read · D|Period, input and output grants|R|
|`GET /v2/invoices/{id}/`<br>getV2InvoicesId|billing<br>document, document_line, snapshot, tax_fact, allocation|id|200 Invoice|Session<br>billing.read · W|Reprint permission and snapshot version|R|
|`GET /v2/products/{id}/`<br>getV2ProductsById|catalog<br>product, sku, unit, barcode, price, tax_class|id|200 ProductDetail|Session<br>products.read · G|Unique SKU and codes, hide cost, validate units|R|
|`PATCH /v2/products/{id}/`<br>patchV2ProductsById|catalog<br>product, sku, unit, barcode, price, tax_class|Command + Product<br>id, CSRF, IK, Version|200 Outcome|Session<br>products.write · G|Unique SKU and codes, hide cost, validate units|M|
|`GET /v2/categories/{id}/`<br>getV2CategoriesById|catalog<br>category|id|200 CategoryDetail|Session<br>categories.read · G|Active parent, no cycles, sibling names|R|
|`PATCH /v2/categories/{id}/`<br>patchV2CategoriesById|catalog<br>category|Command + Category<br>id, CSRF, IK, Version|200 Outcome|Session<br>categories.write · G|Active parent, no cycles, sibling names|M|
|`GET /v2/users/{id}/`<br>getV2UsersById|accounts<br>app_user, user_role, employee, branch_access, warehouse_access|id|200 MembershipDetail|Session<br>users.read · B|Unique email, assigned employee, delegation|R|
|`PATCH /v2/users/{id}/`<br>patchV2UsersById|accounts<br>app_user, user_role, employee, branch_access, warehouse_access|Command + Membership<br>id, CSRF, IK, Version|200 Outcome|Session<br>users.manage · B|Unique email, assigned employee, delegation|M|
|`GET /v2/branches/{id}/`<br>getV2BranchesById|business<br>branch, registration, site|id|200 LocationDetail|Session<br>branches.read · B|Parent installation and state|R|
|`PATCH /v2/branches/{id}/`<br>patchV2BranchesById|business<br>branch, registration, site|Command + Location<br>id, CSRF, IK, Version|200 Outcome|Session<br>branches.manage · B|Parent installation and state|M|
|`GET /v2/warehouses/{id}/`<br>getV2WarehousesById|business<br>warehouse, site, branch|id|200 WarehouseDetail|Session<br>warehouses.read · W|Parent branch, immutable site after use|R|
|`PATCH /v2/warehouses/{id}/`<br>patchV2WarehousesById|business<br>warehouse, site, branch|Command + Warehouse<br>id, CSRF, IK, Version|200 Outcome|Session<br>warehouses.manage · W|Parent branch, immutable site after use|M|
|`GET /v2/customers/{id}/`<br>getV2CustomersById|parties<br>customer, party, party_address, price_list|id|200 PartnerDetail|Session<br>customers.read · G|Contact, credit and pricing delegation|R|
|`PATCH /v2/customers/{id}/`<br>patchV2CustomersById|parties<br>customer, party, party_address, price_list|Command + Partner<br>id, CSRF, IK, Version|200 Outcome|Session<br>customers.write · G|Contact, credit and pricing delegation|M|
|`GET /v2/suppliers/{id}/`<br>getV2SuppliersById|parties<br>supplier, party, party_address|id|200 PartnerDetail|Session<br>suppliers.read · G|Identity and GST details, scope history|R|
|`PATCH /v2/suppliers/{id}/`<br>patchV2SuppliersById|parties<br>supplier, party, party_address|Command + Partner<br>id, CSRF, IK, Version|200 Outcome|Session<br>suppliers.write · G|Identity and GST details, scope history|M|
|`GET /v2/employees/{id}/`<br>getV2EmployeesById|people<br>employee, employment, department, designation|id|200 EmployeeDetail|Session<br>people.read · B|Dates, user match, omit pay|R|
|`PATCH /v2/employees/{id}/`<br>patchV2EmployeesById|people<br>employee, employment, department, designation|Command + Employee<br>id, CSRF, IK, Version|200 Outcome|Session<br>people.manage · B|Dates, user match, omit pay|M|
|`GET /v2/settings/{id}/`<br>getV2SettingsById|business<br>business_settings, document_policy, system_setting|id|200 TradingSettingsDetail|Session<br>settings.read · I|Allowlisted preferences and policy versions|R|
|`PATCH /v2/settings/{id}/`<br>patchV2SettingsById|business<br>business_settings, document_policy, system_setting|Command + TradingSettings<br>id, CSRF, IK, Version|200 Outcome|Session<br>settings.manage · I|Allowlisted preferences and policy versions|M|
|`GET /v2/attendance/devices/{id}/`<br>getV2DevicesById|devices<br>device, device_config, site|id|200 DeviceDetail|Session<br>device.read · W|Serial, paired site, approved model|R|
|`PATCH /v2/attendance/devices/{id}/`<br>patchV2DevicesById|devices<br>device, device_config, site|Command + Device<br>id, CSRF, IK, Version|200 Outcome|Session<br>device.manage · W|Serial, paired site, approved model|M|

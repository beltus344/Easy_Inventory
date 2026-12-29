# Domain and route inventory

The current wire format remains `Data`, `Row`, `Change` and `Batch` in [domain.ts](../../frontend/src/types/domain.ts). A revision and 20 resource arrays travel together. Legacy rows have string fields including a local business date and integer paise. [models.ts](../../frontend/src/types/models.ts) describes the distinguishing fields. [contracts.ts](../../frontend/src/api/contracts.ts) checks the session, every base row and resource, the revision and the four monetary or stock schemas below. Additional declared types guide incremental adoption. They do not imply complete runtime validation of foreign keys or nested JSON.

|Domain|Type or runtime check|Owner and compatibility rule|
|---|---|---|
|Identity and grants|User, Role, Permission, sessionUser|[access](../../frontend/src/constants/access.ts) and session store. Explicit grants replace defaults.|
|Installation|BusinessConfiguration, Installation|Settings row. Completion, owner proposal and initial site IDs are optional on older installations. Keep owner contacts private.|
|Locations|Branch, Warehouse|A receiving or selling site is resolved from either collection. Warehouse references its parent branch.|
|Catalog|Product, ProductVariant, productSchema|Variants are separately saleable SKUs with parent IDs. Additional codes and historical prices are optional. Preserve leading zeros.|
|Inventory|InventoryBalance, stockSchema, StockMovement|Base quantity per site and SKU. Signed movement plus resulting count and reference. Transfer links both legs.|
|Partners|Supplier, Customer|One counterparty per document. Walk-in sales have no customer. Wholesale selection and discounts are inputs to a quote.|
|Purchasing|Purchase, PurchaseReturn|Single SKU per demo order. Partial receipt invoices reference order and previous count. Return links original and reverses amounts.|
|POS|Cart, Item, Line in [calculation](../../frontend/src/features/taxation/calculation.ts), Shift|Separate active and held carts per operator, site and document mode. Shift is bound to terminal and operator.|
|Billing|SaleRecord, saleSchema, Invoice, IssueSnapshot, SaleReturn|The [issue snapshot](../../frontend/src/features/billing/snapshot.ts) holds names, tax identity, print settings and initial tenders. The issued row holds frozen line JSON, time and totals. Older documents may lack a snapshot.|
|Payments|Payment, paymentSchema|Tender records, later collections and reversals reference the document. Supplier flows use a separate sign when computing cash.|
|Accounting|Account, LedgerEntry|Manual entries plus projections of sales, purchases and tenders in [ledger](../../frontend/src/features/accounting/ledger.ts).|
|People and equipment|Employee, Attendance, HardwareDevice|Employees reference device and employee code. The current device directory is attendance-specific. [Device contracts](../architecture/HARDWARE_BRIDGE.md) cover proposed terminal peripherals.|
|Synchronization|SynchronizationTransaction, [QueueItem, CartState, SyncLog and Acknowledgment](../../frontend/src/offline/types.ts)|Queue identity, ownership and lease metadata survive refresh. Preserve older rows on read.|
|Administration|Settings, categories, transfers, audit|String rows remain generic. Split out nested preferences, grant sets and append-only events when versioned endpoints are agreed.|

## Browser routes and data consumers

See [Router](../../frontend/src/app/router.tsx), [navigation](../../frontend/src/app/navigation.ts) and [grants](PERMISSION_MATRIX.md). All secured screens currently mount the shared workspace. The last column identifies the future data boundary.

|Path|Feature under frontend/src/features|Future resources or operations|
|---|---|---|
|`/`, `/login`, `/forgot-password`, `/reset-password`|auth|Resolve session, sign in and recover access|
|`/unauthorized`, unmatched paths|app/Router notices|Permission denial, sign-in redirect or authenticated 404|
|`/dashboard`|dashboard|Scoped sales, purchase, inventory and finance summaries|
|`/products`, `/categories`|products, categories|Catalog, variants, labels, imports, archive|
|`/branches`, `/warehouses`|branches|Site registry and scoped balances|
|`/inventory`|inventory|Balances, movements, counts, transfers|
|`/purchases`, `/suppliers`|purchases, customers/Partners|Orders, receipts, payable, settlement and returns|
|`/customers`|customers/Partners|Pricing, statements, receivables|
|`/pos`|pos|Shifts, checkout, local queue, drawer events|
|`/billing`, `/sales`|billing, sales, payments|Estimates, issue, history, collections, returns and reprints|
|`/accounting`|accounting|Accounts, entries, scoped books|
|`/employees`, `/attendance`, `/me`|employees, attendance|People, mappings, events, personal workday|
|`/reports`|reports|Scoped aggregates, GST simulation, exports|
|`/settings`, `/settings?setup=1`|settings|Preferences, private installation, audit, recovery, hardware|
|`/profile`|auth|Signed-in identity and password change|

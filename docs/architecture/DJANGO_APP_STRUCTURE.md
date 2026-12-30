# Proposed Python and Django organization

Directory names below describe a future sibling of the existing frontend. No Python package is required for the current app.

```text
backend/
  manage.py                  pyproject.toml and locked dependencies
  config/
    settings/                base, development, testing, production
    urls.py                  wsgi.py, asgi.py, celery.py
  common/                    IDs, money types, errors, request context
  posting/                   cross-domain orchestration and transaction ordering
  apps/
    accounts/ business/ access/ synchronization/ audit/ operations/
    taxation/ catalog/ parties/ purchasing/ pos/ billing/ sales/ matching/
    inventory/ accounting/ payments/ people/ devices/ attendance/ reports/
  templates/                 invoices, receipts, reports
  tests/                     contracts, concurrent sessions, migrations, recovery
hardware-bridge/             separate future terminal package with adapters and tests
```

Use 20 persistent application owners and one read-only reports app. Keep common and posting as model-free Python packages. Branches and warehouses share business site invariants. Suppliers and customers share parties. Matching joins issued bills to receiving. Sales owns both types of physical return. Notifications and durable jobs share operations. Access depends on identity and locations, while accounts needs neither locations nor employees for its initial migration. Avoid an all-purpose settings app.

## Module contract

For each row, models.py and migrations/ own exactly the corresponding [dictionary group](../database/DATA_DICTIONARY.md). Use explicit through models. serializers.py defines separate command and redacted read schemas. views.py and urls.py expose the indicated versioned resource families through [the operation register](../api/API_DATABASE_MAPPING.md) and [proposed additions](../api/API_CONTRACT_REVIEW.md). services.py owns local mutations, selectors.py scoped reads, permissions.py action and object grants, validators.py domain rules and tests/ positive, rejection and transaction cases. tasks.py is only for the listed derived work. A dash means no worker. Migrations follow the [dependency plan](../database/MIGRATION_STRATEGY.md).

|App and model focus|Serializer, view and URL families|Service and selector|Permission and validator|Task and module test|
|---|---|---|---|---|
|accounts · users, roles, sessions|auth, users, roles, permissions|Rotate credentials and read active grants|Self/delegation, password policy and epoch|Session expiry sweep. Revoke across tabs.|
|business · installation and sites|installation, settings, branches, warehouses, terminals|Complete setup, resolve site and series|Bootstrap or admin, enforce singleton and hierarchy|— Race two owners.|
|access · scope links|users/access|Replace delegated links, compute allowed sites|Bound delegates to own authority|— Reject foreign warehouse.|
|synchronization · commands and grants|sync, status, cursors, recovery|Reserve identity and expose authorized replay|Owner proof, payload and scope equality|Feed retention. Race same key.|
|audit · events|audit|Append event and filter historical targets|Auditor, redact sensitive fields|Protected export. Deny log mutation.|
|operations · jobs and alerts|jobs, notifications, preferences|Enqueue once, select inbox and results|Owner and source authorization, lease token|Dispatch/cleanup. Crash before publish.|
|taxation · policies, rates and classes|gst, tax|Resolve effective version and preview|Tax manager or scoped preview, dates and exact scale|— Test local odd paise.|
|catalog · families, SKUs, prices|products, categories, catalog|Maintain tree and resolve barcode/price|Catalog writer, restricted costs, no cycles|Import validation. Duplicate across variants.|
|parties · customers and suppliers|customers, suppliers, terms|Manage profiles and select addresses|Separate role grants, validate GST identity and terms|— Test party with both roles.|
|purchasing · orders and deliveries|purchases, approve, receive|Freeze order and compute remaining quantities|Separate approval, cap cumulative receipt|— Competing deliveries.|
|pos · shifts and carts|pos/checkout, shifts, carts|Own drawer transitions, select held carts|Operator and terminal, count and shift state|— Prevent double close.|
|billing · documents and tax facts|invoices, issue, corrections, PDF|Issue once and select frozen print version|Document scope, line sums and number|PDF. Reprint after seller change.|
|sales · sale and return links|sales, returns, purchase return|Check entitlements and select original effects|Return and override authority, full quantity|— Duplicate return with fresh key.|
|matching · supplier invoices|supplier-invoices|Match delivery and select uninvoiced units|Payables, supplier and quantity consistency|— Reject double billing.|
|inventory · balances and moves|inventory, counts, transfers|Apply ordered legs and select available stock|Both sites, same SKU and tracking|Low-stock evaluation. Last-unit race.|
|accounting · accounts and journals|accounting, periods|Post or reverse and read trial balance|Finance, period and balancing|Reconciliation check. Reject one-paise drift.|
|payments · tender and settlement|payments, refunds, drawer movements|Apply allocations and read outstanding|Payment or refund grant, proof and caps|Provider status inquiry. Reject duplicate evidence.|
|people · employment and roster|employees, shifts under attendance|Assign staff and read effective roles|HR, own profile exception, pay privacy|— Reject overlapping assignments.|
|devices · local mappings|devices, attendance/devices|Bind capability and select effective mapping|Device administrator, terminal/site match|— Reject stale device code.|
|attendance · punches and workdays|attendance, events, corrections|Accept immutable punch and select day|Self or site manager, time and source|Recompute day. Duplicate and overnight tests.|
|reports · no tables|reports, dashboard, statements, exports|Combine scoped selectors at a shared cutoff|Intersection of grants, bound range and kind|Asynchronous export. Test totals without fan-out.|

Root URL composition delegates each route once. Cross-app commands enter posting with an explicit context and call model-owning services in [lock order](../database/CONCURRENCY_CONTROL.md). For example, purchasing validates a delivery, inventory appends movements and accounting posts approved value before synchronization seals the result. No signal emits a second financial effect. No service imports HTTP views. Hand back IDs and typed results. Do not introduce reverse schema dependencies just to display a report. Generate versioned OpenAPI with a reviewed DRF schema tool such as drf-spectacular and compare against approved examples before merging.

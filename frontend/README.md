# Easy Inventory

Unified Inventory Management, POS & Billing System

A self-hosted, frontend-only React application for Indian businesses. The development experience uses MSW and sample business records. Production needs the documented Django REST Framework API. Payment recording, financial reports and hardware events are simulations. No backend or deployment is included.

## Local setup

Run these commands in the directory containing this README. Use Node 26.15.1 LTS with npm 11.21.3 (bundled). The root `.nvmrc` pins the tested patch. Supported build tools are Node 26.15.1 or later on 26.x and npm 11.21.3 or later on 11.x or 12.x. No Docker, secrets or remote services are required.

```sh
npm ci
npm run dev
```

Visit the URL printed by Vite. Choose a development role under the sign-in form and click **Sign in**. The selector fills the mock credentials. All development accounts use `Inventory@123`. Their passwords can be changed for the current page lifetime. A development reset opens the simulated reset link in the same tab. Session restoration uses a development user ID in session storage. Remember email saves only the email. Production expects a server-managed cookie.

|Role|Development email|
|---|---|
|Super Admin|admin@easy.test|
|Business Owner|owner@easy.test|
|Business Admin|business@easy.test|
|Manager|manager@easy.test|
|Accountant|accounts@easy.test|
|Inventory Manager|inventory@easy.test|
|Cashier|cashier@easy.test|
|Employee|employee@easy.test|

## Try the workflows

- Sign in as Super Admin for the full workspace. Use the header location filter, Ctrl/⌘ K for search, and the account menu to sign out. The placeholder cube can be replaced in public/icon.svg. Run `node scripts/icons.mjs` with Chrome installed to regenerate PWA icons. Receipt branding comes from Settings → Business.
- In the demo choose **Set up business** on Dashboard or Settings using a settings writer. Review legal and display identity, optional logo, contact details, GST, fiscal year, first sites, terminal, documents, simulated payment and proposed owner. This private wizard retains existing records. Only the future backend can create the owner or authorize installation.
- Use distinct SKUs for variants and lots. Enter additional codes separated by commas. A gram-based SKU uses unit `g` and a per-gram price in rupees. Enter POS weight in kg to three decimals. Pack size adds whole base units. Set an optional reorder level at or above minimum stock. Details show previous prices after edits.
- In **Categories**, both **Add category** and **Edit** let you choose a category or subcategory as the parent. Choosing a parent sets the type to **Subcategory**. Choose **No parent** for a top-level category. The picker omits the item being edited and disables its descendants to prevent loops. The table shows the saved row even if a previous search would hide it.
- In Inventory, **Edit stock** keeps the row's product and preselects its location. You can choose any available branch or warehouse, even when the table is filtered. Saving updates only the selected location. **Adjustment** sets the final count. **Stock in** adds the entered units. Use **Record movement** to choose a different product. The first movement selects a site when this tab has none. If a different site is already selected, use **View** beside the saved balance to switch.
- **All locations** combines balances in Products. POS sells from one branch or warehouse at a time. Open tabs in the same browser profile on the same origin receive saved changes. POS keeps intentional price overrides until you choose **Use catalog price**. Issued documents retain their original values.
- In Products → Import CSV, download the template. Enter Name, SKU, Price, Cost, GST, Barcode and Quantity in order. The last two columns may be dropped from the right. Use plain decimal rupees, integer units, one product per line, and double quotes around names with commas. Limits are 500 rows and 1 MB per uploaded file. Preview every row, fix errors, select an opening location for stock and confirm once. Table exports are display reports. Partner details also export statements in paise.
- Products → Barcode labels prints existing identifiers as internal Code 39 on A4. Select a product, code, quantity and dimensions, add up to 100 labels, review and print at actual size. No EAN or UPC is generated. Test paper and scanning before operational use.
- Approve an order or use the combined approval and receiving action. Receive within the remaining quantity. Each partial receipt posts a separate simulated invoice. Pay a supplier in Purchases or open a partner's details to settle a balance. Purchase documents support a single SKU per entry. Returns reverse the whole document.
- Choose a branch, open a cashier shift and enter opening cash. The register pins the selected site for the session. With no previous selection it starts at the configured initial branch or the first available branch. Confirm the visible selling site before checkout. Press F2 to search, scan `8901234567100` or select a tile. Enter the sample coupon `SAVE10`, press F4, then record a simulated payment. Use Billing → Create invoice for estimates, credit or debit notes and invoices without the shift requirement. Cash outside a matching open drawer is marked separately. Cash movement records require an amount and reason. Reprints use frozen issue details and provisional references.
- Use print preview to select 58 mm, 80 mm, A4 or A5. Match thermal paper width in the operating system print dialog. Hardware controls in Settings are local simulators. Keyboard-wedge scanning accepts text and the configured Enter or Tab suffix.
- Assign a device in Employees after adding it under Attendance → Devices. The simulated scan button records check-in and check-out. Employees have access to their own workday. Attendance uses a single same-day shift and a fixed 09:00–18:00 IST schedule.
- Reports follow the location in the header. Stock valuation and warehouse reports are current snapshots. Enter a date interval for period reports. Accounting uses illustrative double-entry postings and excludes opening balances. Do not use these figures or illustrative GST documents for filing.

## Offline behavior

Development uses the MSW worker. The production PWA precaches the application shell on the first successful online visit. Use separate origins for the two workers. The browser's install control is available on supported secure origins. The update prompt is deferred on transaction screens and while any local cart, held cart or pending sale needs attention.

Start a session and shift while connected. The loaded application can take sales offline. Refreshing or reopening the app requires online session verification before protected data is visible. A cached shell never authorizes a user. Browser storage contains local business data. Use managed terminals and do not clear site data, change origins or reset the browser profile with unsynced work.

EasyInventoryDB v2 upgrades v1 in place, retaining the 15 stores, previous transaction IDs, carts and retry information. It stores carts by operator, site and document context. Stock, provisional invoice sequence, transaction, payments, cart clearing and queue entry are committed atomically. The full UUID identifies the transaction. Printed references use a provisional prefix and short identifier pending server numbering. While connected the active operator's pending queue retries with backoff. Click the synchronization counter to inspect errors and retry. A conflict remains in the queue until the server accepts it. Reconcile actual stock with the server operator before retrying. Conflicting stock changes and affected shift closure wait for pending sales. Other operators can open their own shift. The terminal count shows other pending work. Sign back in as the originating cashier to retry. Review conflicts individually. A local lease guards simultaneous dispatch across tabs.

The independent EasyInventoryMockService database simulates persistent server records in development only. It contains no login passwords. The administrator workspace download covers visible records and has no restore option. For pending transactions, open Synchronization or Settings → Backup. Request persistent storage if available. Export your pending sales and keep this confidential file secure. Recovery requires the original account, terminal and business. Newly restored entries require individual review. Browser data can be lost. Full recovery and unattended backup require the backend.

See [terminal recovery](docs/DATA_RECOVERY.md), [offline operation](docs/OFFLINE_ARCHITECTURE.md), [cash handling](docs/FINANCIAL_RULES.md), [historical documents](docs/INVOICE_SNAPSHOT_RULES.md) and [valuation](docs/INVENTORY_VALUATION.md).

## Configuration

The checked-in files are ready to use. `npm run dev` loads `.env.development`, starts Mock Service Worker (MSW) before sign-in and enables the hardware simulators. Development runs entirely in the browser with no backend, paid service, cloud database or API key. `npm run build` loads `.env.production`. Production runtime forces mock authentication and hardware simulation off. Production sign-in requires the Django API.

For local overrides, copy `.env.example` to `.env.development.local` and restart Vite. Rebuild for production changes. Vitest uses `.env.test`. The shared Zod schema in [src/config/env.ts](src/config/env.ts) validates the settings before Vite starts and again in the browser. Use exactly `true` or `false` for flags. [src/config/branding.ts](src/config/branding.ts) supplies the browser and manifest metadata.

**Every `VITE_` value is public**, including values in local overrides. Keep passwords, database credentials, signing secrets and private keys on the server. Validation rejects unrecognized `VITE_` names and endpoint URLs containing login credentials, query strings or fragments. Only use public values in the fields below.

|Variable|Default and meaning|
|---|---|
|VITE_APP_NAME|Easy Inventory, canonical product name|
|VITE_APP_SHORT_NAME|Easy Inventory, install label|
|VITE_APP_DESCRIPTION|Unified Inventory Management, POS & Billing System|
|VITE_APP_VERSION|1.0.0, displayed release version|
|VITE_APP_ENV|development or production, also accepts staging and test|
|VITE_API_BASE_URL|/api/v1, the common Axios and MSW API path. For a separate Django host, use its HTTP(S) origin followed by /api/v1|
|VITE_ENABLE_MOCK_API|true in development, false in production. Production excludes the MSW import and identity picker|
|VITE_ENABLE_OFFLINE|true in both modes. Dexie opens EasyInventoryDB automatically before the login screen, with no database URL, credentials or manual setup. With false, billing submits directly to the workspace API|
|VITE_ENABLE_PWA|true, builds the installable shell|
|VITE_ENABLE_HARDWARE_SIMULATION|true in development and false in production. Controls test devices in Settings and simulated scans in Attendance|
|VITE_HARDWARE_BRIDGE_URL|http://127.0.0.1:8765, display configuration only. No automatic connection|
|VITE_DEFAULT_CURRENCY|INR, the display currency for amounts stored in integer paise|
|VITE_DEFAULT_LOCALE|en-IN, Indian digit grouping and currency formatting|
|VITE_DEFAULT_TIMEZONE|Asia/Kolkata, business dates and attendance times|

## Verification

See [Phase 12 acceptance](docs/phase-12/FRONTEND_ACCEPTANCE_REPORT.md), the [isolated benchmark](docs/phase-12/PERFORMANCE_REPORT.md) and [API verification](../docs/backend-handoff/INTEGRATION_PLAN.md#contract-verification).

```sh
npm run check
npm run e2e
npm run preview
```

The check command runs type checking, ESLint, Vitest and a production build with a credential leak check. Build alone with `npm run build`. Playwright uses a temporary Chrome profile, starting or reusing the dev server at 127.0.0.1:5184 and preview at 127.0.0.1:4184. Build first. Set PW_CHANNEL to another installed Playwright Chromium channel if needed. The browser suite uses mock writes only in isolated contexts.

Read the [Phase 11 report](docs/phase-11/CHANGE_REPORT.md) and [remaining limitations](docs/phase-11/REMAINING_LIMITATIONS.md) before integration.

See [architecture and permissions](docs/ARCHITECTURE.md), [API contracts](docs/API_CONTRACTS.md), [deployment](docs/DEPLOYMENT.md) and [phase checks](docs/IMPLEMENTATION_PROGRESS.md).

# Easy Inventory backend

Django runs as a single WSGI application for one business. Phase 14.1 covers private setup, sessions, delegated access and assigned locations. Phase 14.2 adds catalog and contact records with transactional commands. Phase 14.3 adds accounting configuration and financial drafts. Phases 14.4 and 14.4B add quantity-based inventory, multi-line counts and transfers, purchasing, physical returns and supplier draft comparison. The [API specification](../docs/backend-handoff/API_SPECIFICATION.yaml) marks implemented operations with `x-implementation` values `django-14.1`, `django-14.2`, `django-14.3`, `django-14.4`, `django-14.4b`, `django-14.5`, `django-14.5b` and `django-14.6`. Other modules remain proposals or simulations.

## Native macOS setup

Use Homebrew Python 3.12 and PostgreSQL 16.16 or a later PostgreSQL 16 patch. From the repository root, prepare a virtual environment on first use.

```sh
cd backend
"$(brew --prefix python@3.12)/bin/python3.12" -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
python -m pip check
```

Skip environment creation on later starts. `requirements-dev.txt` includes the runtime pins in `requirements.txt`. The frontend-only mode remains independent of Python. No Docker, Redis, Celery or external service is needed.

### Check the database first

Use only the dedicated PostgreSQL 16 cluster. Keep other installations and services untouched. Check its status and listener before running commands.

```sh
pg16="$(brew --prefix postgresql@16)/bin"
cluster="$(brew --prefix)/var/postgresql@16"
"$pg16/pg_ctl" -D "$cluster" status
"$pg16/pg_isready" -h 127.0.0.1 -p 5434
```

On the configured Mac the cluster runs manually with a port override. Only when this cluster is stopped and port 5434 is free, start it with the same override.

```sh
"$pg16/pg_ctl" -D "$cluster" -l "$HOME/easy-inventory-pg16.log" -o "-p 5434 -c listen_addresses=127.0.0.1" start
```

On a new machine, have the cluster operator first verify the server, then provision a password-authenticated login `easy_inventory_dev` without superuser, role creation or database creation privileges. It owns only the UTF-8 development database `easy_inventory_dev` and disposable `test_easy_inventory_dev`. Revoke public database access. Apply role-specific SCRAM rules before broader trust rules for local sockets and loopback, then verify incorrect passwords fail. Keep the server on loopback. Other pre-existing trust rules remain a risk on a shared computer.

### Local configuration

This workspace already has a private `.env`. On a new checkout use `(umask 077 && cp -n .env.example .env)` and edit only the private copy. Use independent randomly generated secrets. Percent-encode the database password in the URL. For a new file the following command fills blank placeholders without echoing either secret. Enter the password already set by the cluster operator.

```sh
python - <<'PY'
from getpass import getpass
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import quote
path = Path(".env")
text = path.read_text()
if "DJANGO_SECRET_KEY=\n" not in text or ":YOUR_PASSWORD@" not in text:
    raise SystemExit("Existing configuration left unchanged.")
password = getpass("Database password: ")
if not password:
    raise SystemExit("Empty password.")
path.chmod(0o600)
path.write_text(text.replace("DJANGO_SECRET_KEY=\n", "DJANGO_SECRET_KEY=" + token_urlsafe(64) + "\n")
                .replace(":YOUR_PASSWORD@", ":" + quote(password, safe="") + "@"))
PY
```

|Setting|Purpose|
|---|---|
|`DJANGO_SETTINGS_MODULE`|Select `config.settings.development` for manage.py. Tests explicitly select `config.settings.testing`. The WSGI default is production.|
|`DJANGO_SECRET_KEY`|Private signing key of at least 50 characters. Keep it stable across restarts.|
|`DJANGO_DEBUG`|Local troubleshooting only. Production refuses debug mode.|
|`DJANGO_ALLOWED_HOSTS`|Comma-separated exact host names without ports.|
|`DATABASE_URL`|Explicit PostgreSQL URI with login, encoded password, host, port and database. Testing substitutes only the dedicated test database name.|
|`CSRF_TRUSTED_ORIGINS`|Optional comma-separated additional trusted origins. Same-origin Vite proxy requests preserve Host and need no extra entry.|
|`APP_TIMEZONE`|Business timezone `Asia/Kolkata`. Django uses aware timestamps.|
|`EMAIL_BACKEND`|Django file backend for development. Reset mail stays under ignored `.secrets/mail/` with a private directory. Tests use memory. Never send reset codes to console logs.|
|`LOG_LEVEL`|Application log level, normally `INFO`.|
|`SESSION_IDLE_SECONDS`, `SESSION_ABSOLUTE_SECONDS`|Optional development limits, default 900 and 28800 seconds. Operational approval is pending.|

No backend value belongs in a `VITE_` variable. Before migration, check the connected identity. Django also checks the server version, encoding, login privileges and local address on connection.

```sh
python manage.py shell -c 'from django.db import connection; c=connection.cursor(); c.execute("SELECT current_database(),current_user,host(inet_server_addr()),inet_server_port(),version()"); print(c.fetchone())'
python manage.py check
python manage.py migrate --plan
python manage.py migrate --noinput
python manage.py runserver 127.0.0.1:8000
```

Expect database and login `easy_inventory_dev` on `127.0.0.1:5434` with PostgreSQL 16.16 or a later 16 patch. Stop if anything differs. Start [connected Vite](../README.md#connect-to-django) in another terminal. Use a separate browser profile for local session cookies.

## Initial setup

From `backend/`, a trusted operator can authorize the first installation. Use a new private file name each time.

```sh
.venv/bin/python manage.py issue_setup --output "$HOME/easy-inventory-setup-$(date +%s).txt"
```

Read the code privately from that file and enter it at [setup](http://127.0.0.1:5185/setup). Remove the file securely after use. The 0600 file is created exclusively. The code expires after 30 minutes, can be claimed once and is exchanged for a session-bound proof. Reissuing invalidates earlier codes and claims. Completion must occur before the original expiry. The six steps create the business, preferences, optional registration, year, first owner, branch, shop, warehouse and terminal atomically. The owner signs in separately. Completed installations reject further setup. There is no public signup, default password or superuser grant.

## Authentication and access

- Request `GET /api/v1/auth/csrf/` first. Send the current `csrftoken` value as `X-CSRFToken` on unsafe requests, including anonymous login and setup. Same-origin sessions use an HttpOnly, SameSite=Lax cookie. Session expiry and an account epoch are enforced server-side. Password change preserves the current session, while reset, explicit revocation and access changes invalidate older sessions.
- Email addresses are trimmed and lowercased in full. PostgreSQL checks canonical form and uniqueness. Django handles password hashing, validation and expiring reset codes. In development, read the latest private reset mail and enter the code on the reset screen within 30 minutes. Delete spent test mail locally.
- Database-backed limits count failed or pending logins per identity over 15 minutes. Login, reset, change and installer claim allow five attempts per identifier, recovery requests three. Each action has a further limit of 50 per observed source address in the same window. Review trusted proxy addressing, email delivery and denial-of-service controls before release.
- Application Super Admin and Business Owner may delegate Business Admin and lower roles. Business Admin may delegate Manager, Accountant, Inventory Manager, Cashier and Employee. Employee is self-service only and assigned alone. Direct account permissions are resolved separately. No role enables authoritative journal posting. Lists omit accounts with permissions, roles or grants outside the operator's scope. Use Settings to manage delegated accounts.
- Access PATCH requires the current version. Supply the complete role, branch and warehouse lists. Omitted terminal assignments are preserved. Branch grants expose the shop. Warehouses additionally require explicit warehouse grants and active sites. Branch access alone never reveals warehouse sites. Only existing enabled terminals can be used. Creating new terminal hardware identities remains outside this phase.

## Catalog and contacts

Use `/api/v2/` with the existing session and CSRF header. Products, categories, catalog brands, units and tax classes, customers and suppliers each support a paginated collection, detail, create, PATCH and explicit archive. Use `search`, `status` (active by default), `sort` (prefix with `-` for descending), `page` and `page_size`. For an exact product match, send `barcode` as text including leading zeros. A product resource ID identifies a SKU. A default SKU and its variants share the family name, image, description, brand and category.

**Access.** An active branch assignment and the relevant action are required. Records are shared across this installation. An explicit branch, site or terminal context is checked separately. Generic catalog commands reject terminal context. Terminal context is reserved for the scoped register APIs. Command status is restricted to the original actor with current access.

|Default roles|Phase 14.2 permissions|
|---|---|
|Super Admin, Business Owner, Business Admin|Manage the catalog, pricing, CSV, customers and suppliers. Read master data audit events.|
|Manager|Same management actions without audit access.|
|Inventory Manager|Read costs, edit catalog details and conversions, export products and manage suppliers. Creating a SKU requires an initial price and separate price authority. No catalog archive or import.|
|Accountant|Read catalog and costs. Manage contacts without customer pricing changes.|
|Cashier|Read catalog with purchase cost hidden. Manage customers without pricing changes.|
|Employee|No catalog, directory or command access.|

**Writes.** Use one fresh UUID for `commandId` and `Idempotency-Key` per logical mutation. For PATCH and changes to SKU prices, conversions and barcodes send the current version in `If-Match`. Archive takes `version` and `reason` in the body. A successful response includes the resource ID and version. After a lost response, retry identical input and headers or query `commands/{id}/`. A changed request under the same key returns 409. A stale version returns 412. Reload, review and submit any corrected command with a new UUID. The client retains uncertain retries in memory only. Existing IndexedDB v2 records never feed these endpoints.

**Catalog.** Use integer paise strings for INR prices. History records the server time of a change. Purchase price is a reference. GST rates, HSN/SAC, inclusive or exclusive pricing, minimum and reorder quantities are configuration only. Enter quantities in the base unit with up to six decimal places. Conversions use a positive ratio to that base. Archive variants before their default SKU. Retired codes stay reserved. Contact codes can be generated automatically. Matching name and phone, an existing email or a matching GSTIN requires review. Account balances remain unavailable. Stock history fixes the base unit and tracking rules.

**CSV.** Download the connected product template. Use rupees with up to two decimal places, active unit codes and a text barcode column. Preview up to 100 rows and 250,000 characters. Import validates the batch again and saves all rows in a single transaction. Export includes basic fields and the primary barcode for up to 1,000 active SKUs. Use category or brand filters on the API to narrow a larger export. CSV is unsuitable for full backups. Barcode preview uses the browser print dialog. Printer compatibility requires physical testing.

## Accounting and billing

Use the existing session, CSRF token, UUID command protocol and authorized branch grants. All paths below are relative to `/api/v2/`. Writes return a command outcome. Send `If-Match` on account PATCH and complete PUT replacements. Archive and close requests take a version and reason in the body. All command-backed changes create audit events. The financial audit feed and master audit feed are separate.

|Resources|Workflow|
|---|---|
|`accounting/years/` and `accounting/periods/`|Read installation years. Create an open period within a year using inclusive start and exclusive end. POST to `{id}/close/` only after review. Draft journals prevent closure. There is no reopen command.|
|`accounting/accounts/`|Create groups and posting accounts. A parent must be an active group with the same classification. Use PATCH to edit or POST to `{id}/archive/` for unreferenced accounts. There are no predefined books.|
|`accounting/journal-drafts/`|Choose an open period, a date inside it and at least two distinct posting accounts. Each line uses one side and a positive integer paise string. Debits and credits must balance.|
|`billing/drafts/`|Choose the fiscal year, type and optional customer or supplier. Enter SKU quantities in base units, unit prices and absolute discounts. Only exact whole-paise gross amounts are accepted. The server leaves tax and payable amounts unknown.|
|`billing/settings/` and `billing/series/`|Configure paper, receipt width and footer for each type. Register one inactive prefix per type and year at business scope or under the selected branch registration. Counters and prefixes cannot be reset through the API.|
|`accounting/audit/`|Read financial and register events with actor, request, command, action, time and affected record identity. No raw customer, journal or document body is returned.|

Supply `context.branch` for draft writes and series registration. Drafts cannot move across branches. Lists are paginated. Use `branch` and `period` for journals, `branch`, `year` and `kind` for documents, and `year` or `state` for periods. Journal and billing drafts support detail reads and full replacement. Print templates support full replacement. Series registration is create-only.

Super Admin and Business Owner manage configuration, drafts and financial audit. Business Admin and Accountant read the chart and periods and manage branch drafts. Other roles have no default finance access. Every role is denied journal posting, reversal and statutory issuance. These are conservative development grants pending separation-of-duty review. See [financial boundaries](../docs/database/FINANCIAL_TRANSACTION_DESIGN.md#phase-143-draft-boundaries).

## Inventory and purchasing

Use the same session, CSRF, UUID replay and conflict rules as [catalog writes](#catalog-and-contacts). The [contract](../docs/backend-handoff/API_SPECIFICATION.yaml) marks 21 operations with `django-14.4` and eight with `django-14.4b` (121 through Phase 14.4B). All writes require a reason and `context` with `branch` and `site` UUIDs. Each command against an existing resource URL requires its current `If-Match` version. Lists support scope, search and pagination. Omit `site` only to read across assignments. Quantities are fixed-point strings with at most six decimal places and must fit the base unit scale. Keep leading zeros in serial and batch identifiers.

|Assigned role|Stock and purchasing actions|
|---|---|
|Super Admin, Business Owner, Business Admin, Manager|Operational access plus approval, reconciliation and physical disposition. A submitter cannot approve their own order, return, transfer or count.|
|Inventory Manager|Read, open, adjust, count, request, dispatch and receive transfers. Submit orders and returns and receive purchases.|
|Accountant|Read stock and purchases.|
|Cashier, Employee|No access to these endpoints.|

- Read `inventory/sites/` before selecting a location, including when it has no balances. `inventory/balances/` accepts `sku` and `eligible=true` for available stock. `inventory/movements/` includes signed changes, reasons, command IDs and resulting balances. Use `expectedVersion` on observations and adjustments, zero only for a new balance. `inventory/adjustments/` accepts `opening`, `in`, `out` or `set` with an optional configured unit code. The disposition action uses paired physical movements.
- Submit 1–100 distinct `lines` to `inventory/counts/` (SKU, condition, tracking fields, expectedVersion, observed quantity and optional note) or `inventory/transfers/` (source balance, expectedVersion, quantity and optional unit, with a shared destination). Legacy single-line forms still work. Use the document ID and version for subsequent commands. Cancel and recount on drift.
- Approve and dispatch at the source. Approval accepts all requested amounts by default or a positive base quantity per line up to the requested amount. Receive selected lines at the destination with one new reference per delivery across the document. Both site grants must remain current. Use `discrepancy/` there against an outstanding line with a base quantity, reason and shortage, damage or excess. Reports leave transit open. Review `inventory/reconciliation/?issues=true` for ledger differences.
- For inventory lookups, combine an assigned `site`, exact `barcode` or `sku` and `eligible=true` on balances. Read active products, valid conversions and applicable prices separately. The response is a snapshot, never a reservation. Connected checkout rechecks terminal scope, prices and stock inside its transaction.
- POST to `purchases/` with supplier, reference and 1–100 lines. Use one line per SKU with base quantity and `unitPaise`. Approval adds no stock. Receive against the order using line IDs, splitting batches or serials as needed. Use one unique reference per supplier delivery. Review `purchases/receipts/` for physical receipts. References are uppercase after normalization. Cancel before dispatch or first delivery. Once partly received, the outstanding obligation remains open.
- Submit `purchases/returns/` against a receipt with a unique reference and original receipt line IDs. Use base quantities and, if reclassified, the current physical condition. Pending claims reduce the returnable quantity. Cancelling a pending request releases the claim. A different user approves and deducts stock atomically. Both steps require stock adjustment authority plus the respective purchase permission.
- Use `purchases/matches/` with receipt, supplier invoice draft ID and draftVersion. Purchase, supplier, cost and document reads are required, plus document write to compare. Review the saved comparison under Matches. Changed drafts supersede previous comparisons. Correct the draft and compare again. One complete receipt per invoice is supported.
- See [ledger guarantees and limits](../docs/database/INVENTORY_LEDGER_DESIGN.md#phase-144-connected-operations). Supplier credit, payables, supplier settlement, valuation, GST issue and financial write-offs remain disabled.

## Local connected register

Phase 14.6 adds ten operations for a total of 159 across 123 Django paths. Use the [API specification](../docs/backend-handoff/API_SPECIFICATION.yaml) with the same session, CSRF and command rules. The register is disabled with production settings.

1. Under **Settings** assign an operator a branch, a terminal and any needed warehouse. The Cashier role permits operating an assigned terminal. Manager, Business Admin, Business Owner and Super Admin can also review other operators within their location access. A reviewer needs no till assignment for review. An administrator cannot self-assign a till in this interface. An account without an assignment cannot open the register. Disabling an operator preserves their drawer. Restore their access to resume work.
2. Configure a positive Retail price and use the restricted non-taxable flag. Zero GST by itself grants no eligibility. An installation with a GST registration cannot check out. Use INR, an active fiscal year and eligible stock. Selecting a customer records their identity. Pricing remains retail without customer discounts. Choose a location on **Point of sale**, enter opening cash and scan a complete code or select a product. F2 focuses search and F4 opens payment. Use configured units and one line per serialized unit.
3. Use **Hold cart** to persist work online before leaving the page. An unsaved cart is in memory. Resume revalidates prices and stock. Cancel a stale held cart and rebuild it. The server never reserves stock on hold. If checkout is interrupted, reopen the register as the original operator. Follow [checkout recovery](../docs/backend-handoff/OFFLINE_SYNC_PROTOCOL.md#connected-checkout-recovery). Verify a saved receipt, acknowledge a conflict or explicitly cancel an unreceived command. Never repeat an uncertain payment under a new ID.
4. Enter exact allocations and actual cash tender. Use a unique reference across both electronic methods. Enter 6–40 letters, digits, underscores or hyphens with at most 12 digits. Never enter card details, account numbers or credentials in any field. Use **Sales** to retrieve an internal receipt, inspect payments, request full returns, review requests and inspect shifts. Browser print supports A4, A5, 58 mm and 80 mm layout selection. Physical printer compatibility remains unverified.
5. Resolve saved carts, cash adjustments and returns before closing. A variance keeps the till and operator occupied until a different authorized reviewer accepts it. A reviewed full cash-only return refunds the original retained amount from the open return drawer. Electronic and split returns remain unpaid. For a single fully allocated UPI or card payment, an authorized reviewer other than the requesting cashier can choose **Accept handover** in **Sales → Outstanding** and record a reason. The obligation stays there after reconciliation. Split payments and ambiguous cases still block closing. No gateway or manual electronic settlement is enabled.

See [transaction rules](../docs/backend-handoff/TRANSACTION_RULES.md#connected-register) for API behavior and policy limits.

## Offline cash pilot

Use synthetic sales with the local Django settings and the connected frontend on a secure origin or loopback. Keep the demo origin separate. The browser needs Web Crypto, IndexedDB and Web Locks. No additional service or configuration secret is needed.

1. The assigned cashier opens a shift online. A different Manager or higher with review and stock access opens **Sales → Shifts → Offline control**. Choose exact quantities at this site, check the batch and serial, enter a reason and issue the grant. Share the one-use code privately at the till.
2. The cashier chooses **Point of sale → Offline register**, pairs within ten minutes, checks storage and verifies the allocated lines. Keep this tab open. Only a previously verified session can use the register during a network outage. A reload or restart requires online session verification.
3. Use **Check and synchronize** to check reachability. When disconnected, select an allocated item or scan its exact code, enter the base quantity and tendered cash and record a provisional sale. Wait for the receipt. Never enter an uncertain connected checkout as another sale. Stop at the first of eight hours from issuance, 100 sales or ₹25,000 cumulative retained cash. Reconnecting never renews a grant.
4. Return online as the original cashier on the same profile. Review each status and receipt. Follow [recovery instructions](../frontend/docs/DATA_RECOVERY.md) for failures. After all acknowledgments, resolve any remaining checkout and seal the manifest. A different authorized reviewer checks the receipts, cash and goods, records a reason and releases unused stock before shift close.
5. Revocation and expiry preserve reservations. For an unused unpaired code the supervisor revokes, the cashier confirms zero sales and a reviewer verifies before release. For a paired device preserve the original journal. Record an investigation for discrepancies. Never substitute another device or issue replacement stock before reconciliation.

## Schema and limits

The migrated database has 78 tables including Django infrastructure and 67 applied migrations. Phase 14.6 adds three tables in one migration. Phase 14.5B adds two tables and three migrations. Existing full returns acquire their original base quantities and obligations from immutable allocations. Historical checkouts require no retroactive action. Phase 14.5 adds 12 tables and 11 migrations. Phase 14.4 added ten tables and nine migrations. Phase 14.4B added four tables and three migrations. Reference data includes five unit codes and four price lists. Migration does not complete installation.

|Owner|Tables|
|---|---|
|Accounts|`accounts_user`, `accounts_user_groups`, `accounts_user_user_permissions`, `accounts_loginevent`|
|Django|`auth_group`, `auth_group_permissions`, `auth_permission`, `django_content_type`, `django_session`, `django_migrations`|
|Business|`business_installation`, `business_businesssettings`, `business_registration`, `business_fiscalyear`, `business_branch`, `business_site`, `business_warehouse`, `business_terminal`, `business_terminalsite`|
|Access and audit|`access_branchaccess`, `access_warehouseaccess`, `access_terminalaccess`, `audit_auditevent`|
|Products|`products_category`, `products_brand`, `products_unit`, `products_product`, `products_sku`, `products_barcode`, `products_unitconversion`, `products_pricelist`, `products_price`, `products_taxclass`, `products_taxrate`|
|Customers and suppliers|`customers_party`, `customers_partyaddress`, `customers_customer`, `suppliers_supplier`|
|Commands|`commands_command`, referenced by an optional foreign key on `audit_auditevent`|
|Accounting|`accounting_account`, `accounting_period`, `accounting_journal`, `accounting_journalline`|
|Document configuration|`business_documentpolicy`, `business_numberseries`|
|Billing|`billing_document`, `billing_documentline`, `billing_snapshot`|
|Inventory|`inventory_lot`, `inventory_serial`, `inventory_balance`, `inventory_movement`, `inventory_stockcount`, `inventory_transfer`, `inventory_transferdiscrepancy`|
|POS|`pos_shift`, `pos_cart`, `pos_adjustment`, `pos_checkoutattempt`, `pos_offlinegrant`, `pos_allowance`, `pos_submission`|
|Sales|`sales_sale`, `sales_allocation`, `sales_salereturn`, `sales_returnitem`|
|Payments|`payments_payment`, `payments_allocation`, `payments_cashmovement`, `payments_refund`, `payments_refundobligation`|
|Purchases|`purchases_purchaseorder`, `purchases_orderline`, `purchases_receipt`, `purchases_receiptline`, `purchases_purchasereturn`, `purchases_returnline`, `purchases_invoicematch`|

A year ends at the exclusive anniversary boundary. GSTIN format and receipt preferences are identity and configuration only. Statutory processing, financial posting and production offline use remain disabled. The application records request IDs, actor and affected entity IDs. Failed login identifiers are keyed digests. Audit records are append-oriented. Privileged database writes and bulk ORM operations can bypass application protections.

## Verification

Run inside `backend/` with the virtual environment active. Pytest uses real PostgreSQL and a pre-provisioned test database. Transaction tests flush **test data only**. Keep the test database disposable and never point it at a business installation. Connected tests start temporary loopback servers and isolated Chrome profiles, including the two-terminal offline drill. They require the [frontend toolchain](../README.md#run-in-a-browser-with-sample-data), installed frontend dependencies and Chrome. Run the separate mock Playwright suite afterwards to avoid concurrent browser load. Migration tests use rollback-only schemas in the test database for fresh creation, upgrades through Phase 14.5B to 14.6 and reversal. Never reverse a populated catalog to test a migration.

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py migrate --check
python manage.py spectacular --validate --fail-on-warn --file "$TMPDIR/easy-inventory-api.yaml"
python -m pip check
ruff check .
ruff format --check .
DJANGO_SETTINGS_MODULE=config.settings.testing pytest
```

Production settings require explicit process configuration with debug off, a dedicated `easy_inventory` database, HTTPS origins, secure cookies, production hosts and the SMTP backend. Run `python manage.py check --deploy --settings=config.settings.production` with isolated production settings. HSTS is limited to the application host pending domain review. Deployment through Coolify, proxy trust, mail delivery, privileged account protection, MFA, recovery, privacy and audit retention require separate approval. No production services are configured here.

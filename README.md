# Easy Inventory

Easy Inventory is an inventory, point of sale and billing application for Indian businesses. The frontend supports local evaluation with sample records, simulated payments and devices, and offline checkout during an active session.

**Phase 14.6 adds a [supervised offline cash pilot](backend/README.md#offline-cash-pilot) to the [local connected register](backend/README.md#local-connected-register) alongside [inventory and purchasing](backend/README.md#inventory-and-purchasing).** Django and PostgreSQL also support private installation, sign-in, account recovery, assigned locations, delegated user administration, the catalog, contacts, accounting and billing drafts. Only explicitly non-taxable sales at unregistered INR installations are eligible. Gateway payments, statutory issuance, valuation and accounting posting remain unavailable. Keep real sales, customer records and production credentials out of development.

The [frontend acceptance report](frontend/docs/phase-12/FRONTEND_ACCEPTANCE_REPORT.md) and [Phase 13 architecture](docs/phase-13/ARCHITECTURE_REPORT.md) are historical references. See the [decision register](docs/architecture/ARCHITECTURE_DECISIONS.md) for approvals and the [API specification](docs/backend-handoff/API_SPECIFICATION.yaml) for implemented operations. Further modules require separate approval.

## Run in a browser with sample data

Use Node.js 26.15.1 LTS and its bundled npm 11.21.3. For a persistent per-user runtime, follow the [nvm installation guide](https://github.com/nvm-sh/nvm#installing-and-updating) if needed. Run `nvm install` once at the repository root and `nvm use` in each new frontend shell to select `.nvmrc`. This also applies to connected mode and backend browser tests.

On the configured Apple Silicon Mac, the verified standalone runtime is available under `~/.local/opt`. Select it in each shell that runs npm or the connected browser test. This leaves system Node and startup files unchanged.

```sh
export PATH="$HOME/.local/opt/node-v26.15.1-darwin-arm64/bin:$PATH"
node --version
npm --version
```

Install the locked frontend dependencies on first setup and start Vite.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. Select a demo role under **Fill demo credentials** and click **Sign in**. To try checkout, choose a location, open a cashier shift, add a product and record a simulated sale. For later starts, use `npm run dev` from `frontend/`.

The checked-in development defaults enable MSW and simulated devices. IndexedDB opens automatically. No backend, database URL, API key, Docker installation or hosted service is needed. See the [frontend guide](frontend/README.md) for workflow examples and the [public environment variables](frontend/README.md#configuration). Keep local overrides in `frontend/.env.development.local`. Every `VITE_` value is visible to browser users.

## Connect to Django

Use the [backend setup guide](backend/README.md) to prepare Python 3.12, a private environment file and PostgreSQL 16 on `127.0.0.1:5434`. Once configured, start Django and Vite in separate terminals from the repository root.

```sh
cd backend
.venv/bin/python manage.py runserver 127.0.0.1:8000
```

```sh
cd frontend
VITE_ENABLE_MOCK_API=false VITE_ENABLE_HARDWARE_SIMULATION=false npm run dev -- --host 127.0.0.1 --port 5185 --strictPort
```

Use a separate browser profile. For a new installation follow the [operator procedure](backend/README.md#initial-setup) and open [private setup](http://127.0.0.1:5185/setup). After setup use [sign in](http://127.0.0.1:5185/login). The development proxy forwards only `/api/v1/` and `/api/v2/` to Django. Connected mode requires the same origin and explicit server permissions. Demo credentials work only in mock mode.

With an authorized account, open **Categories** to manage categories, brands, units and tax classes. Use **Products** for variants, pricing, labels and CSV tools. **Customers** and **Suppliers** manage contacts. These pages use the [resource APIs](backend/README.md#catalog-and-contacts). They require a live connection. Existing EasyInventoryDB v2 demo data and pending sales stay in the browser.

The Business Owner can open **Settings → Create user** to configure a second reviewer. Assign **Manager**, the branch and any relevant warehouses, including both sides of a transfer. Use a separate profile to sign in as the reviewer. Individual accounts must have distinct operators. Access changes sign out the affected account. These are sign-in accounts, independent of employee and payroll records.

In **Inventory**, select the shop or warehouse. Use **Opening stock** once per stock identity and **Adjust** on an existing balance. Choose **Count** or **Transfer** on a balance and use **Add stock line** for more items. **Counts** and **Transfers** require an independent reviewer. Dispatch at the source, then switch to the destination to receive all or part of the shipment. In **Purchases**, submit an order against an active supplier. Have a second authorized user approve it, then record each delivery with a unique supplier reference. Use **Reconciliation** for read-only checks. In **Receipts**, choose **Return goods** for independent approval or **Match invoice** to compare a draft from Billing with one delivery. Refresh to see another user's decisions. See [roles and operational limits](backend/README.md#inventory-and-purchasing).

For local POS testing use **Settings → User access** to assign a separate cashier a branch, a till and the warehouse if needed. Mark an eligible product **Non-taxable for local checkout** in **Products** and receive sellable stock at the chosen site. Sign in as the cashier and open **Point of sale**. Review history and approve requests from **Sales** using a different authorized account. Keep a network connection throughout. After an interruption, reopen the register under the same operator and review the checkout before taking another payment. Use **Sales → Outstanding** to follow up on unpaid electronic returns. The production backend disables these register operations.

An authorized owner can create accounts and a period under **Accounting**, then enter balanced journal drafts. Under **Billing**, save unnumbered drafts, configure print layouts or register an inactive series. Use the assigned branch for each draft. No financial report is available until posting policies have been approved and implemented.

## Commands

Run these commands inside `frontend/`. The repository root has no package manager or orchestration requirement.

|Command|Purpose|
|---|---|
|`npm ci`|Install the versions in the frontend lockfile on first setup or after dependency changes.|
|`npm run dev`|Start Vite for browser development.|
|`npm run lint`|Run ESLint.|
|`npm run typecheck`|Check TypeScript without emitting files.|
|`npm run test`|Run Vitest unit and component tests.|
|`npm run build`|Build `frontend/dist/` and check output for demo identity and credential patterns.|
|`npm run check`|Run typecheck, lint, Vitest and the production build.|
|`npm run e2e`|Run Playwright after a build. Chrome is the default channel.|
|`npm run preview`|Preview the latest production build locally. Sign-in requires a server.|

Playwright starts or reuses development on `127.0.0.1:5184` and preview on `127.0.0.1:4184`. Keep the two worker origins separate. Use `PW_CHANNEL` for another installed supported Chromium channel.

The connected Chrome check runs inside backend pytest with its own test data and local Vite server. Run the browser suites sequentially for diagnosis. Passive save notifications now allow clicks on the navigation underneath them. The connected test checks restored location data, URLs and headings separately. Earlier intermittent route-heading delays have no confirmed single cause. Keep traces from failed runs and check the destination URL, session response and worker origin before retrying.

## Repository map

|Path|Responsibility|
|---|---|
|[backend/](backend/)|Django accounts, business setup, access, catalog, contacts, commands, accounting, billing, inventory, purchases, POS, sales, payments, audit, migrations and PostgreSQL tests.|
|[frontend/](frontend/)|React 19, strict TypeScript, Vite, Tailwind CSS, React Router, Zustand, TanStack Query, Axios and Zod. Dexie manages IndexedDB, MSW supplies development responses and the production PWA caches the shell.|
|[frontend/docs/](frontend/docs/)|Frontend implementation, workflows, financial rules, [audit evidence](frontend/docs/audit/PROJECT_STATUS_REPORT.md) and [Phase 11 results](frontend/docs/phase-11/CHANGE_REPORT.md).|
|[docs/](docs/README.md)|Shared architecture, database decisions, API transition, hardware and backend handoff.|
|[AGENTS.md](AGENTS.md)|Repository-wide development and verification instructions.|

One Git repository covers the workspace. Keep application-specific configuration in its own directory. The Django modular monolith uses DRF and PostgreSQL. Redis and Celery are deferred until background processing is commissioned. A separate [local hardware bridge](docs/architecture/HARDWARE_BRIDGE.md) would communicate with supported devices at the terminal. The bridge is still proposed.

The root ignore rules cover private environment files, key material, generated outputs and the default names of confidential workspace and recovery downloads. Review staged contents before sharing. Git ignore rules cannot detect sensitive values embedded in a tracked file.

Before any release, review the [Coolify and routing plan](docs/architecture/DEPLOYMENT.md) and [remaining limits](frontend/docs/phase-12/REMAINING_LIMITATIONS.md). Live use requires verified server authentication, permissions, transactional and financial controls, recovery, physical device testing and deployment acceptance.

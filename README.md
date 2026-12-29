# Easy Inventory

Easy Inventory is an inventory, point of sale and billing application for Indian businesses. The frontend supports local evaluation with sample records, simulated payments and devices, and offline checkout during an active session.

**Phase 12 is conditionally accepted for backend integration.** The [acceptance report](frontend/docs/phase-12/FRONTEND_ACCEPTANCE_REPORT.md) covers local verification, release blockers and the [proposed integration package](docs/backend-handoff/INTEGRATION_PLAN.md). The repository contains the frontend and shared guidance. Django, the local hardware bridge and deployment are future work. Keep real sales, private customer records and production credentials out of the demo.

## Run in a browser

Use Node.js 26.15.1 LTS and its bundled npm 11.21.3. With nvm, run `nvm install` from the root to use `.nvmrc`. From the repository root, install the locked dependencies on first setup and start Vite.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. Select a demo role under **Fill demo credentials** and click **Sign in**. To try checkout, choose a location, open a cashier shift, add a product and record a simulated sale. For later starts, use `npm run dev` from `frontend/`.

The checked-in development defaults enable MSW and simulated devices. IndexedDB opens automatically. No backend, database URL, API key, Docker installation or hosted service is needed. See the [frontend guide](frontend/README.md) for workflow examples and the [public environment variables](frontend/README.md#configuration). Keep local overrides in `frontend/.env.development.local`. Every `VITE_` value is visible to browser users.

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

## Repository map

|Path|Responsibility|
|---|---|
|[frontend/](frontend/)|React 19, strict TypeScript, Vite, Tailwind CSS, React Router, Zustand, TanStack Query, Axios and Zod. Dexie manages IndexedDB, MSW supplies development responses and the production PWA caches the shell.|
|[frontend/docs/](frontend/docs/)|Frontend implementation, workflows, financial rules, [audit evidence](frontend/docs/audit/PROJECT_STATUS_REPORT.md) and [Phase 11 results](frontend/docs/phase-11/CHANGE_REPORT.md).|
|[docs/](docs/README.md)|Shared architecture, database decisions, API transition, hardware and backend handoff.|
|[AGENTS.md](AGENTS.md)|Repository-wide development and verification instructions.|

One Git repository covers the workspace. Keep application-specific configuration in its own directory. The proposed [Python backend](docs/backend-handoff/README.md) uses Django and Django REST Framework as a modular monolith with PostgreSQL, Redis and Celery. A separate [local hardware bridge](docs/architecture/HARDWARE_BRIDGE.md) would communicate with supported devices at the terminal. Neither service exists yet.

The root ignore rules cover private environment files, key material, generated outputs and the default names of confidential workspace and recovery downloads. Review staged contents before sharing. Git ignore rules cannot detect sensitive values embedded in a tracked file.

Before any release, review the [Coolify and routing plan](docs/architecture/DEPLOYMENT.md) and [remaining limits](frontend/docs/phase-12/REMAINING_LIMITATIONS.md). Live use requires verified server authentication, permissions, transactional and financial controls, recovery, physical device testing and deployment acceptance.

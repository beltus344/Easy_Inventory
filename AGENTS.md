# Easy Inventory contributor instructions

These instructions apply across the repository. Check for more specific instructions in the affected directories. Use English for code comments, user-facing text, documentation and reports.

## Working in this repository

- Start with the [root guide](README.md) and `git status --short --branch` at the repository root. Preserve unrelated changes. Keep a single Git root and each application's own tooling and lockfiles.
- The running application is in `frontend/`. Consult its [setup guide](frontend/README.md), [source map](docs/architecture/README.md) and relevant feature and test files before editing. Follow existing naming, branding and feature boundaries. Keep changes scoped to the task.
- Future Django and hardware work is described in [the handoff](docs/backend-handoff/README.md). Treat it as proposed until explicitly commissioned. Keep frontend-only development usable without Python, Docker, cloud services or external credentials.
- Keep shared decisions under [docs](docs/README.md) and implementation details with the owning application. Link to existing material. Preserve historic audit reports, screenshots and test evidence. Label proposed behavior and observed results separately.
- Do not initialize nested repositories. Commit, push, publish or deploy only when requested. Avoid destructive resets of source, terminal storage or pending work.

## Frontend and data integrity

- Work in `frontend/` for npm commands. Use the existing strict TypeScript, Vite, React, Tailwind and npm setup. Reuse shared controls, the API client, environment parser and access checks. Keep dependencies justified by the task.
- Every `VITE_` value is public. Validate frontend settings in [env.ts](frontend/src/config/env.ts) and document public changes in the example and frontend README. Keep secrets, private overrides, real customer data and device credentials out of source and logs.
- Keep development mocks and hardware simulations clearly labeled. Keep both disabled in production. Use isolated test profiles and synthetic records. Route guards and locally computed transactions require independent server validation in a future integration.
- Preserve integer paise, explicit drawer scope, immutable issue snapshots and location-specific stock. Follow the linked [data rules](docs/database/README.md) before changing financial or inventory logic. Surface unresolved policy questions.
- Migrate IndexedDB incrementally. Preserve pending transaction UUIDs, ownership, reservations and retry state across upgrades, logout and recovery. Require matching acknowledgments. Never use storage deletion as a migration or repair.
- Keep MSW and production PWA checks on separate origins. A cached shell grants no access. Keep authenticated responses out of worker caches.

## Verification and handoff

- Add regression coverage for defects and retain existing assertions. For frontend or cross-cutting configuration changes run `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` and `npm run e2e` from `frontend/`. Build before browser tests. See [commands](README.md#commands).
- For docs-only changes verify links and paths. For ignore rules test representative sensitive and generated paths plus intended tracked examples using `git check-ignore -v --no-index`. Review tracked files separately.
- Report what changed, what actually ran, failures, unresolved decisions and remaining integration risks. Distinguish local acceptance from release approval.

# Phase 12 frontend acceptance

**29 December 2026 · Local frontend checks passed.** This review covers repository preservation, development workflows and the built app shell. It uses isolated browser profiles and synthetic records. Real authentication, live payments, statutory reporting, physical hardware and deployment remain outside this acceptance.

## Repository preparation

- The initial tree was clean at `f0c8be0`. A single Git repository at the workspace root was on `main` with local tracking reference `origin/main` at the same commit. No remote update was attempted.
- All 183 tracked paths belong to `frontend/`. The SHA-256 comparison of tracked file content before and after preparation matched. Git reported no frontend difference. Existing audit reports, screenshots, source, environment settings, package files, tests and local configuration stayed in place. Build and test commands regenerate ignored output.
- The [architecture review](../architecture/README.md) contains both actual trees, reuse points and remaining structural risks. The additions are four root files (`AGENTS.md`, `README.md`, `.gitignore` and `.editorconfig`) and eight shared Markdown files indexed in [docs](../README.md). No existing tracked file was modified.
- `git check-ignore --no-index --stdin` verified 49 representative excluded paths and 19 included paths. Cases included nested Playwright credentials, current and future environment overrides, keys, development outputs, backups, Python caches, public examples, Django migrations and documentation evidence. `git ls-files -ci --exclude-standard` returned no tracked paths matching ignore rules. These commands check filenames only. Sensitive values inside source files require separate review.
- The example, development, test and production files each had exactly the 14 fields in the [Zod schema](../../frontend/src/config/env.ts). All four parsed successfully and all 14 names appear in the [frontend README](../../frontend/README.md#configuration). Development enables mocks and simulation. Production disables both. The offline database has no connection URL. No new environment settings or services were required.

## Verification from the existing frontend package

Node 26.0.0, npm 12.2.2 and Chrome 159.0.8154.113 were available locally. Existing installed dependencies were used. No installation was required.

|Command in `frontend/`|Observed result|
|---|---|
|`npm run lint`|Passed with no ESLint diagnostics.|
|`npm run typecheck`|Passed strict TypeScript checks.|
|`npm run test`|63 tests passed in 19 files, 6.35 seconds.|
|`npm run build`|Vite 7.3.8 transformed 2,959 modules in 2.95 seconds. Production marker check passed. Workbox reported 41 precache entries totaling 1,426.97 KiB.|
|`npm run e2e`|18 of 18 Chrome tests passed on one worker in 1.8 minutes. Development used port 5184 and production preview used 4184.|

The [original browser workflows](../../frontend/tests/app.e2e.ts), [responsive checks](../../frontend/tests/layout.e2e.ts) and [transaction regressions](../../frontend/tests/phase11.e2e.ts) ran without changes. They cover protected routing, all admin screens on mobile, checkout and reprinting, archive valuation, operator handoff, recovery import, duplicate dispatch across tabs, offline operation and worker separation. The [Phase 11 evidence](../../frontend/docs/phase-11/REGRESSION_TEST_REPORT.md) describes individual assertions.

Non-blocking output included a Node experimental localStorage warning, two Rollup warnings about Zod annotations and color environment warnings from Playwright. All commands exited successfully.

## Additional acceptance checks

A separate headless Chrome run used temporary local development and preview servers on ports 5186 and 4186. These checks are recorded separately from the 18 committed browser tests.

1. On a fresh development origin before login, inspect IndexedDB. EasyInventoryDB contained all 15 stores. The queue included the compound installation, terminal and operator index plus shift and lease expiry indexes.
2. Use a fresh browser context for each demo role. Verify its initial screen and load the paths below directly. The three administrators reached Settings. Each of the other five roles was redirected to the unauthorized page on direct Settings access.

|Role|Direct page verified|Settings|
|---|---|---|
|Super Admin|`/settings`|Allowed|
|Business Owner|`/settings`|Allowed|
|Business Admin|`/settings`|Allowed|
|Manager|`/reports`|Denied|
|Accountant|`/accounting`|Denied|
|Inventory Manager|`/warehouses`|Denied|
|Cashier|`/pos`|Denied|
|Employee|`/me`|Denied|

3. Open `/products` directly on the production preview. The shell returned HTTP 200. The missing `/api/v1/auth/session/` endpoint returned HTTP 404. Sign-in displayed the unavailable-service notice and no demo selector. This confirms the expected local boundary without Django.
4. Check the manifest name, both icon responses, JavaScript MIME type for `sw.js` and active production worker. All passed. The sampled pages emitted no uncaught page errors or observed HTTP requests to origins outside the two temporary servers. The servers and browser were closed after verification.

## Decision

Continue frontend evaluation with mock records. Keep the Phase 11 C2 production gate open. The checks establish browser behavior and preservation of the existing frontend. They cannot certify server-side authorization, concurrent multi-terminal posting, independent financial accuracy, physical devices or a hosted environment. Review [the remaining limitations](../../frontend/docs/phase-11/REMAINING_LIMITATIONS.md) and [backend proposal](README.md) before any separately authorized integration work.

# Final test and technical verification report

29 December 2026 · local macOS arm64, Apple M1, Node 26.15.1, npm 11.21.3, headless Chrome 159.0.8154.113, one Playwright worker. Run commands from `frontend/` except Git checks at the root. Temporary isolated test contexts used development origin 127.0.0.1:5184 and production preview 127.0.0.1:4184.

## Results

|Command or check|Observed result|
|---|---|
|`npm run lint`|Passed, no ESLint findings.|
|`npm run typecheck`|Passed, strict TypeScript, no emit.|
|`npm run test`|Passed 90 tests in 23 files, 2.45 s.|
|`npm run build`|Passed, Vite 7.3.8 build in 3.11 s. Production guard succeeded.|
|`npm run check`|Passed typecheck, lint, the same 90 tests and production build. Build 2.74 s.|
|`PHASE12_SCREENSHOTS=1 npm run e2e`|Passed 30 Chrome tests in 3.4 minutes. Updated 22 screenshots without writing Phase 11 evidence.|
|`./node_modules/.bin/prettier --check src tests scripts *.ts`|Passed source, tests, scripts and TypeScript configs.|
|`node scripts/check-dist.mjs`|Passed demo identity and sensitive-pattern checks. Production shell rejected URL and storage mock flags.|
|`npm ls --all --json`|Passed. All 458 installed lockfile entries with Node engine constraints accepted the pinned runtime, including the application.|
|Isolated `npm ci --no-audit --no-fund --prefer-offline`, `npm ls --all --json` and `npm run check`|678 packages installed. All 90 tests and build passed. Byte comparison of both output trees matched.|
|`node scripts/check-contract.mjs "$validator_dir"`|OpenAPI 3.0.3 parsed and references resolved, 70 paths, 95 unique operations, 20 workspace collections and 23 v1 payload samples. See [method](../../../docs/backend-handoff/INTEGRATION_PLAN.md#contract-verification).|
|`node scripts/benchmark.mjs`|Two isolated runs. See [measurements and limits](PERFORMANCE_REPORT.md).|
|`git diff --check 5bf1c51`, new-file whitespace and local links|Passed. Original tests, database schema, historical audit, Phase 11 evidence and public environment defaults unchanged. No staged changes.|
|Names, environment and credential review|49 excluded and 19 included path checks, zero tracked ignored paths. Four public files × 14 documented keys. No actual credential identified. [Review scope](SECURITY_REVIEW.md).|

**Unique passing tests** — 63 original unit and component cases plus 27 new cases, 18 original browser scenarios plus 12 new scenarios. Total 120. Repeated checks are counted once. No test was disabled or removed.

## Stage history and fault coverage

- Reproduced 63 unit tests and build on the pinned toolchain. The initial financial characterization exposed five failing edge cases. Fixed rounding, unsupported checkout and receipt paths and supplier reversal behavior. Subsequent stage passed 71 cases and four affected browser tests.
- Catalog stage passed 71 cases and three existing browser checks. Domain, import, setup and offline tests brought the unit suite to 83. The first seven new browser flows had one failure because the warehouse table omitted the parent branch. Added the column and reran setup with four other workflows, all passing.
- Role tests and threshold checks brought the unit suite to 87. Added document type and UI coverage, then ran 88 unit and 28 browser tests successfully. Added two precision and pricing cases and two cross-module and HTTP scenarios for the final gate.
- The first auxiliary temporary source copy omitted README.md, causing the environment documentation test to fail. Including it restored the check. A 153-byte CSS discrepancy exposed Tailwind scanning outside the application. Limiting its source path made clean builds consistent.
- A temporary validation run initially attempted an unused Vite WebSocket blocked by the sandbox. Disabling the listener resolved it. OpenAPI validation also caught repeated If-Match parameters in an intermediate version. They were corrected and validation repeated.

## Runtime decision and warnings

The installed system pair was Node 26.0.0 and npm 12.2.2. The initial patch preceded LTS and lacks later fixes. The [Node release table](https://nodejs.org/en/about/previous-releases) lists 26 as Lithium LTS. The [official distribution index](https://nodejs.org/dist/index.json) identifies 26.15.1 dated 17 December 2026 with npm 11.21.3. The [maintenance schedule](https://github.com/nodejs/Release) covers the 26.x line, not an indefinitely safe patch. Refresh the patch after future compatibility checks.

The matching darwin-arm64 archive was checksum-verified and used through a temporary PATH. Root .nvmrc pins the Node patch. Package and lockfile engines require Node ≥26.15.1 and <27, npm ≥11.21.3 and <13. No global change or package upgrade. Optional Swagger Parser 12.1.0 and Ajv 8.21.0 were installed only in a temporary validation prefix.

|Message|Investigation and handling|
|---|---|
|Rollup removes two misplaced PURE annotations|Both comments originate in Zod v4 core util.js and regexes.js. Production emitted and passed preview tests. Retained locked versions.|
|Node experimental localStorage warning in Vitest|Trace points to MSW CookieStore probing web storage in Node. Browser tests use real browser storage. No persistent test credential store was introduced.|
|Playwright server color warning|FORCE_COLOR overrides NO_COLOR. Affects terminal output. No test exception.|
|Clean install warnings|npm reported uncovered install scripts for esbuild, fsevents and MSW. No allowlist was changed. npm flagged glob 11.1.0 via vite-plugin-pwa → workbox-build and ESLint 9.39.5 as deprecated. [ESLint support status](https://eslint.org/version-support/) confirms the v9 maintenance issue. Schedule a scoped tooling review. No dependency vulnerability clearance is claimed.|

The production precache has 44 entries, 1,446.40 KiB. Manifest name, root start URL, standalone mode, favicon and actual 192 and 512 px icon widths were inspected. The cached navigation fallback uses index.html. A static offline.html is also packaged. HTTPS, live APIs, actual print equipment, physical installs, cross-browser accessibility and production data were outside the test environment.

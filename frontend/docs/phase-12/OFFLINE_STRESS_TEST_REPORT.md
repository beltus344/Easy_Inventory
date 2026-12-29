# Offline and recovery acceptance

**Local verdict** — The exercised queue, recovery and browser scenarios passed. Storage remains `EasyInventoryDB` v2 with 15 stores. No schema migration was added. [Database source](../../src/offline/database.ts) is unchanged from baseline. Development MSW uses a separate snapshot database. All fault injection used isolated databases or temporary Chrome contexts.

|Scenario|Evidence and observation|Boundary|
|---|---|---|
|Disconnect at checkout|app.e2e disconnects a signed-in cashier before recording. Pending 1 becomes 0 after reconnect.|Real Chrome network toggle, simulated server|
|Disconnect during dispatch, lost acknowledgment, repeated send|stress.test throws after forming an accepted workspace, reopens v2, resends the UUID and applies once. offline.test rejects wrong acknowledgment.|Injected transport and result|
|Refresh during checkout|acceptance.e2e reloads in the payment dialog. Stored line discount and cart survive and can post.|No forced process crash mid-Dexie write|
|Close during synchronization|sync.test closes and reopens the database, expires the lease, reacquires it and fences the old completion.|Controlled closure simulation. Browser process kill and power loss still required|
|Multiple tabs|phase11.e2e uses two live tabs. sync.test races concurrent claims. One sender and one matching acknowledgment.|Same origin and terminal|
|Session expiration|sync.test injects 401 and retains review state. App clears session and cache on expiry events.|Real Django cookie expiry and revocation untested|
|Branch and warehouse changes|phase11.e2e checks warehouse checkout without changing branch stock. scanner.test rejects invalid sites. stress.test preserves location and parent.|No adversarial server site authorization test|
|Operator switch and logout with pending sales|phase11.e2e preserves sale across refresh, logout and a different operator shift. ownership.test checks reserved stock and receipt visibility.|Browser profile remains sensitive|
|Terminal and installation switch|stress.test changes the remembered terminal and installation. Foreign claims fail. Original ownership survives.|Injected identifiers, no separate hardware|
|Quota failure|stress.test rejects queue insertion after earlier writes. Sale, tenders, stock, sequence and queue roll back. contracts.test checks recovery guidance.|Injected DOMException, no disk exhaustion|
|Duplicate and invalid recovery|recovery.test checks original owner, invalid shape, duplicate or acknowledged UUID, tender scope, image, discount and recalculated balances. Imports enter review.|Controlled JSON tests, no server signature|
|Schema migration and current records|sync.test opens a v1 fixture in v2. UUID, status, attempts, sale, cart and customer survive. stress.test retries a reopened v2 item.|Representative rows only. No real terminal upgraded|
|Application update with active, held or pending work|stress.test exercises [unfinishedWork](../../src/offline/update.ts) independently for each case. POS, billing and sales also suppress the prompt.|No forced live worker replacement|
|Conflicting price or stock|stress.test checks stale catalog rejection, insufficient stock and retained 409 without automatic resend. Existing exact replay is compared before repricing.|New mock submissions only. Server resolution policy remains|
|PWA shell and cache isolation|app.e2e and phase11.e2e load production preview, verify worker separation and cached shell without authenticated API entries.|An offline shell provides no authenticated cold start|

See [unit tests](../../tests/stress.test.ts), [sync tests](../../tests/sync.test.ts), [recovery tests](../../tests/recovery.test.ts), [browser scenarios](../../tests/phase11.e2e.ts), [new UI cases](../../tests/acceptance.e2e.ts) and the [proposed protocol](../../../docs/backend-handoff/OFFLINE_SYNC_PROTOCOL.md). Never delete site data to recover. Keep the original terminal, account and protected pending export until reconciliation. Server replay, cross-device concurrency, browser eviction, real interruption at commit and inactive-tab worker updates remain required before trade.

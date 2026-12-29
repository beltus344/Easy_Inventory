# Easy Inventory | Authentication, permissions and API readiness

**29 December 2026 · Decision** — suitable for contract design and consumer tests. The only implemented service in this repository is browser MSW. No live Django, email, device, payment or accounting service was available. Production preview returned 404 for the JSON session request. The planned interface in [API_CONTRACTS.md](../API_CONTRACTS.md) should be reconciled with the actual behavior below.

## Access review

### Development-only test identities

`src/mocks/fixtures/users.ts` defines the following synthetic accounts. All start with the same **local demo password** `Inventory@123`. These are fixed fixture identities for mock mode. Do not copy them into deployments. No private credential or environment secret is included.

|ID|Demo name|Role|Development login|Default landing|
|---|---|---|---|---|
|u0|Aditi Sharma|Super Admin|admin@easy.test|/dashboard|
|u1|Karan Shah|Business Owner|owner@easy.test|/dashboard|
|u2|Tanvi Das|Business Admin|business@easy.test|/dashboard|
|u3|Vikram Rao|Manager|manager@easy.test|/dashboard|
|u4|Priya Nair|Accountant|accounts@easy.test|/dashboard|
|u5|Ishaan Patel|Inventory Manager|inventory@easy.test|/dashboard|
|u6|Meera Gupta|Cashier|cashier@easy.test|/dashboard|
|u7|Arjun Sen|Employee|employee@easy.test|/me|

### Effective default matrix

Source of truth is `src/constants/access.ts`. **R** grants module access, **W** includes R and `write:module`, **—** means absent. A write grant alone does not prove a particular button exists. Profile uses a dedicated password action. Price is the independent `override` grant. Grouped columns have identical defaults for each included module.

|Role|Dashboard|Stock|Buying|Trade|POS|Accounting|Staff|Reports|Settings|Me|Profile|Price|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|Super Admin|W|W|W|W|W|W|W|W|W|—|W|Yes|
|Business Owner|W|W|W|W|W|W|W|W|W|—|W|Yes|
|Business Admin|W|W|W|W|W|W|W|W|W|—|W|Yes|
|Manager|R|W|W|W|W|R|W|R|—|—|R|Yes|
|Accountant|R|R|W|W|—|W|—|R|—|—|R|No|
|Inventory Manager|R|W|W|—|—|—|—|R|—|—|R|No|
|Cashier|R|Products R only|—|W|W|—|—|—|—|—|R|No|
|Employee|—|—|—|—|—|—|—|—|—|W|R|No|

- Stock groups `/products`, `/categories`, `/inventory`, `/warehouses` and `/branches`. Buying groups `/purchases` and `/suppliers`. Trade groups `/customers`, `/billing` and `/sales`. Staff groups `/employees` and `/attendance`.
- Individual columns map to `/dashboard`, `/pos`, `/accounting`, `/reports`, `/settings`, `/me` and `/profile`. These and the grouped paths make up the 19 guarded screens in `src/app/navigation.ts` and `src/app/router.tsx`.
- `can` uses the supplied permission array in place of the entire default when present. `src/features/settings/Roles.tsx` limits module choices to the role’s original set, offers edit switches for a subset and an independent price override. Super Admin and Employee are fixed. Serialized settings apply on sign-in. There is no dependency solver for coupled grants.

### Observations and limitations

- **Observed** all eight identities could use the common `/login` portal and sign out. The first seven share a dashboard whose panels and links depend on permissions. Employee sees My workday in a separate layout. Cashier had product Details only and could not enter Settings. Manager lacked the create-entry control in Accounting. Inventory Manager saw Inventory, Stock valuation and Warehouses reports.
- **Tested** protected navigation, role customization, password recovery and session persistence across same-tab refresh. **Source** redirects anonymous visitors to login and denied roles to `/unauthorized`. Root chooses home. Unknown signed-in routes show Page not found. Forgot and reset are public. Profile is a change-password form.
- Startup requests the session before showing guarded routes. User and site live in Zustand. Development stores a fixture ID under `dev-user` in sessionStorage. Remember stores email only in localStorage. Successful logout posts to the service then clears query memory and user. Failed logout shows an error and leaves the session active. After successful logout 15 products and five customers remained in IndexedDB. This demonstrates retention, without establishing access through another user’s screen.
- Forgot password returns a development token for a known identity and passes it to the reset page via query parameters. The mock has one outstanding ticket in memory, no real delivery or timed expiry. Reset consumes it. Changed demo passwords live in a Map until reload. Real session issuance, revocation, rotation, rate limits and recovery delivery are unverified.

### Authorization findings

These are defensive source findings against a local simulation. No live bypass was tested. Production sign-in with the demo service was unavailable.

|Priority|Evidence|Control needed|
|---|---|---|
|Critical · C2|MSW derives identity from browser state and accepts client-computed rows. `src/mocks/state.ts` returns a fixed identity if staff is missing and preserves the original Super Admin even when an employee status changes.|Authenticated server identity, deny inactive or unknown memberships, server-owned amounts and site checks.|
|High|Manager can edit employees. `Employees.tsx` lists every role including privileged ones. The mock commit checks staff write permission without a separate grant for assigning roles.|Separate staff profile, role assignment and privilege delegation. Check allowable transitions independently.|
|High|`visible` in `src/mocks/handlers/data.ts` exempts settings, branches, warehouses, categories and stock from ordinary module filtering. Self-service removes stock and narrows staff and attendance. Settings still travel. No tenant or branch predicate is applied.|Filter fields, rows and relationship lookups before serialization. Return only the settings required by that screen.|
|High|Billing can receive the complete payment array. A purchase-only user receives payments lacking customer IDs, which may include walk-ins. Billing and purchasing writers can change stock and movements via special cases.|Scope reads by purpose and actor. Accept domain commands and derive inventory and payments in trusted code.|
|High|UI checks price overrides but the mock posting layer does not independently re-price. Sales permissions and billing-owned records can diverge. Self-service accepts an attendance row for the current employee without independent time verification.|Authorize individual actions, compute trusted prices and timestamps, and test reduced permissions including stale sessions.|
|Medium|The mock exposes a reset token to a local page. GET session failures of all kinds yield signed-out state. No explicit 403 session-expiry handling.|Separate expired identity, service outage and CSRF responses. Use single-use expiring recovery and generic outward responses.|

## API surface in use

`src/api/client.ts` creates one Axios instance. Its public base defaults to `/api/v1`. All paths below include trailing slashes. It sends JSON Accept, credentials, a ten-second timeout, CSRF cookie name `csrftoken` and header `X-CSRFToken` with XSRF forwarding enabled. Keep the base on a trusted origin. The client cannot establish a Django session by itself.

`src/api/endpoints.ts` defines six auth actions and two data paths. The nine explicit method/path combinations below are implemented in `src/mocks/handlers/auth.ts` and `data.ts`. Input columns show the fields consumed. The shared auth form also sends unused fields and `remember`. Mock successes normally have HTTP 200.

|Method and path|Consumed request|Mock response and constraints|
|---|---|---|
|GET `/api/v1/auth/session/`|Current session|Resolved User or 401|
|POST `/api/v1/auth/login/`|email, password|User, sets local demo identity. Wrong credentials 401, inactive 403|
|POST `/api/v1/auth/logout/`|Empty object|Clears local fixture identity, `{ok:true}`|
|POST `/api/v1/auth/forgot/`|email|Known account gets `{token}` locally, otherwise `{ok:true}`|
|POST `/api/v1/auth/reset/`|email, token, password|Consumes ticket, `{ok:true}` or 400|
|POST `/api/v1/auth/change/`|old, password, active identity|Updates in-memory password, `{ok:true}` or 400|
|GET `/api/v1/workspace/`|Session|Authorized Data snapshot, including empty arrays|
|POST `/api/v1/workspace/`|`{revision,action,changes:[{resource,row,remove?}]}`|Updated Data with incremented revision and audit entry. Stale revision 409|
|POST `/api/v1/sync/`|`{id,sale,payments}` and `Idempotency-Key` equal to sale UUID|`{accepted,workspace}`. Operator and billing grant checked. Conflicts can return 409|

**Shapes.** User has id, name, email, role and optional permissions. Data has a numeric revision and one Row array per resource. A Row is an open string dictionary with id, name and date. Amounts are generally integer paise encoded as strings, dates are business dates, timestamps are ISO strings. Sale lines are JSON inside a string with numeric quantities and paise. See `src/types/domain.ts`, `src/features/taxation/calculation.ts`, `src/features/sales/transactions.ts` and `src/offline/types.ts`. Type assertions do not validate a server response at runtime.

### Generic MSW routes

For **each** resource below the collection is `/api/v1/{resource}/` with GET and POST. An item is `/api/v1/{resource}/{id}/` with GET, PATCH and DELETE. This exhausts the registered resource names. Source inspection also found POST accepted on existing item URLs by the shared handler. PUT is unsupported. The feature screens use the workspace flow, so existence of these handlers does not show that feature pagination or individual service integration works.

|Resource path segment|Governing module|Important fields beyond common keys|
|---|---|---|
|products|products|sku, barcode, category, parent, unit, price, cost, gst, min, status, image|
|categories|categories|kind, parent|
|stock|inventory|location, product, qty, id built from location and product|
|movements|inventory|location, product, delta, qty, ref, note, at|
|transfers|inventory|location, to, product, qty, status|
|warehouses|warehouses|branch, city, state, address, gstin|
|branches|branches|city, state, address, gstin|
|suppliers|suppliers|phone, email, address, gstin|
|customers|customers|phone, email, address, gstin, pricing, discount|
|purchases|purchases|supplier, location, product, qty, price, tax, amount, kind, status, original|
|payments|billing|document, method, amount, location, customer, supplier, operator and shift where present|
|sales|billing|operator, location, customer, shift, kind, taxMode, region, amount, tax, cost, discount, lines, original|
|shifts|pos|operator, location, opened, closed, opening, count, expected, variance, status|
|accounts|accounting|kind, bank, reference|
|entries|accounting|kind, debit, credit, amount, location|
|employees|employees|email, department, designation, role, status, phone, device, code|
|devices|attendance|location, serial, address, status, last|
|attendance|attendance|employee, location, source, start, end, hours, status|
|settings|settings|identity, GST, print, payment, alerts, sync and serialized role grants|
|audit|settings|actor, at, details, action in name|

- **Read contract.** Collection returns `{count,results}`, item returns Row. `page` defaults to 1, `page_size` to 25 with a minimum of one but no maximum. `ordering` defaults to name and accepts a leading minus. `location` uses exact equality and `search` uses case-insensitive substring matching across serialized rows including property names.
- **Observed.** `GET /api/v1/products/?search=rice&page_size=1&ordering=-name` returned 200, count 15 and one result. The word “price” contains “rice”. This differs from field-based product search. Detail `products/p0/` returned 200 with p0. `products/?simulate=500` produced the expected JSON failure. No assertion is made that every generic mutation was exercised.
- **Writes.** POST accepts row data, PATCH merges existing and submitted fields, DELETE removes. All return updated Data. Body identity can override the route record during merge. Generic writes use the service’s current revision, so they lack the same caller-side version check as a batch. Require route/body consistency, constrained fields and explicit concurrency tokens.
- **Persistence.** `src/mocks/state.ts` opens `EasyInventoryMockService` version 1. Store `state` has primary key `id` and one workspace record. A Dexie transaction seeds the workspace on first use and persists successful revisions. This is shared across identities in one browser origin. It does not sync to other devices. MSW bypasses unhandled requests.

## Query, errors and hardcoded behavior

`src/app/providers.tsx` disables query retries and focus refresh, uses network mode always and supplies a render boundary. `src/hooks/useData.tsx` reads `['workspace', user.id]`, stale after 30 seconds, no timed garbage collection. The initial check only verifies that products is an array. Pending sales project into the current operator’s view. `useSave` directly posts Axios batches and checks for a truthy revision, updates catalog and query on success and invalidates on failure. No feature-specific query services or TanStack mutation lifecycle mediate those edits.

`src/api/interceptors.ts` catches some HTML responses by looking for `<!` and raises session-expired on non-auth 401. Error UI prefers a single `detail` string, then status or connection fallback. Validation failures normally return 400, permission errors 403, unknown records 404, invalid methods 405, stale updates 409 and internal errors 500. Structured field errors, throttling, malformed success payloads and outages need distinct treatment.

`src/features/auth/Demo.tsx` directly imports mock users and their demo password behind a development gate. Business fixtures enter through `src/mocks/fixtures/workspace.ts`. No second screen-level product or sales fixture array was found. Hardcoded **rules and choices** remain in product and purchase tax lists, document types, POS and settlement methods, settings tabs, attendance hours, report options and accounting mappings such as `a0` and `a4`. These are distinct from persisted rows and must be reconciled with server capabilities.

## Django handoff

1. Establish versioned request and response schemas, session bootstrap including CSRF cookie for anonymous login, uniform validation errors and tests for permission changes. Design per-action and per-object checks with filtered collections following [DRF permission guidance](https://www.django-rest-framework.org/api-guide/permissions/).
2. No dedicated authoritative APIs exist for tenant membership, user invitation, role delegation, location scope, password email delivery, checkout pricing, invoice allocation, cash movements, payment verification, returns, receiving, stock adjustments, transfer approval, closing periods or audit retention. Define operations before building generic write access.
3. Define durable replay with identity, full payload comparison, atomic postings, stable response and explicit conflict resolution. The mock considers an existing UUID with the same total successful even if other content differs. Require canonical document data in acknowledgments.
4. Plan scoped catalog deltas, deletion markers, bounded collection paging, historical reports and device events. Notifications, backup/restore, real hardware and provider callbacks remain absent. Test server contract fixtures, expired sessions, invalid fields, concurrency and retries before removing the workspace adapter.

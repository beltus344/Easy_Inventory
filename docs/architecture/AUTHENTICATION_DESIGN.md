# Identity, authorization and first installation

## Recommended browser design

Use a server-side Django session over same-origin HTTPS. [Axios](../../frontend/src/api/client.ts) already sends credentials, reads csrftoken and sends X-CSRFToken. Keep sessionid opaque, Secure, HttpOnly, host-only and SameSite=Lax. Store only its lookup digest and server-side epoch, idle and absolute expiry, with a reviewed session backend matching login_session. Rotate at sign-in and privilege changes. Compare current epoch, disabled state and live grant on each request. Set explicit no-store headers on authentication and private API responses.

A short-lived JWT can benefit a future independent device client but adds issuer/audience validation, refresh rotation, replay handling and revocation latency. Persistent bearer tokens increase exposure to injected scripts. Cookie-carried JWTs still require CSRF defenses. Prefer server sessions and a separate limited terminal proof. Never persist browser API credentials in web storage, IndexedDB, service-worker caches or public build variables. Review [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## Secure bootstrap

1. Before first migration define the [custom user model](https://docs.djangoproject.com/en/6.0/topics/auth/customizing/) in accounts' initial migration. Map the password field to the encoded password column. Keep role links explicit. Do not equate a business role with Django superuser status.
2. A trusted installer using restricted host access creates a pending singleton and inactive named owner under an installation lock. Deliver a short-lived single-use activation proof out of band tied to that user and installation. Store no reusable plaintext proof. Allow only a protected claim route. A race can activate one owner under lock. Invalidate proof on success, expiry or replacement.
3. After identity verification and credential creation, issue a restricted setup session. Show the existing wizard and validate installation, legal and display identities, approved GST details, fiscal calendar, first branch, shop, warehouse, terminal, initial access, owner identity and preferences. Complete all required links and mark ready in one transaction. Rotate the session. Reject repeated setup and anonymous installation. Recovery requires operator identity verification, controlled local reissue and audit.

## Session lifecycle

- Establish a same-origin CSRF cookie before any login. Enforce checks on anonymous unsafe endpoints too. [DRF SessionAuthentication](https://www.django-rest-framework.org/api-guide/authentication/) alone is insufficient for login CSRF. Validate Origin, trusted proxy scheme and Host. Disable cross-origin access by default. If necessary use an exact credentialed allowlist and matching CSRF origins. Never wildcard. Use CSP and output escaping, validate uploaded media and isolate private downloads per [Django security guidance](https://docs.djangoproject.com/en/6.0/topics/security/).
- Use Django password validators and a [supported adaptive hasher](https://docs.djangoproject.com/en/6.0/topics/auth/passwords/), preferably Argon2 when its dependency and measured cost are approved. Reject common credentials. Generic errors and uniform recovery responses, no demo reset token in HTTP. Use single-use expiring reset proofs, verified delivery or supervised recovery, rotate session epoch and revoke terminal entitlements. Require current password or step-up for sensitive changes.
- Starting proposals for review are 15-minute idle timeout, 8-hour hard session, reauthentication for refunds, recovery and grant changes, five failed logins per account in 15 minutes plus independent IP limits, and three reset requests per account per hour. Apply progressive delay, monitor abuse and throttle at edge and application. Avoid permanent lockouts. Define privileged MFA and break-glass controls before pilot.
- Logout revokes server session and marks device authorization unusable for that session. Wipe authorized in-memory projections. Retain protected pending evidence. An offline lock cannot guarantee remote logout until reachability returns. On 401 prompt for the original user. Do not automatically replay unknown financial outcomes with a new ID.

## Policy translation

The [observed grants](../backend-handoff/PERMISSION_MATRIX.md) and [route constants](../../frontend/src/constants/access.ts) are the compatibility baseline. Current explicit permission arrays replace defaults. Server proposals below need approval. Derive action grants from active role links, reject incompatible role combinations, intersect with object, location, terminal and business-state constraints, and deny everything unspecified. Do not grant a power by hiding or revealing a button.

|Role|Proposed limit within explicit scope|
|---|---|
|Super Admin|Installation operations, audited recovery and delegated grants. Separate exceptional access. No database superuser rights.|
|Business Owner|Business configuration, policy approvals and financial oversight. Protect last active owner.|
|Business Admin|Delegated staff, sites and settings. No automatic owner transfer, recovery or escalation.|
|Manager|Assigned daily operations, independent approvals and approved override ceilings. No unrestricted system settings.|
|Accountant|Posted finance, settlement, tax, journals and approved reports. No POS or default hardware power.|
|Inventory Manager|Catalog, receiving, counts and approved transfers. Separate supplier settlement authority.|
|Cashier|Assigned checkout, own drawer, minimal customer and saleable price access. Existing full-return capability needs explicit approved limits before enabling. No purchase costs or unrestricted price override.|
|Employee|Own authorized profile and attendance. No peer data, compensation list or financial metrics.|

Apply branch_access first, then explicit warehouse_access under that branch and terminal_site if relevant. Check both transfer ends, delegated users, user-supplied foreign keys and immutable document location. Filter before counts, search, notifications, reports, downloads and cursor creation. Recheck at execution and download of jobs. Keep compensation, provider reconciliation, audit, device pairing, backup, restoration, refunds and recovery as separate grants. Never permit direct restoration from a web settings toggle. Audit grants, denials, cross-scope attempts and sensitive reads. [Offline authority](OFFLINE_SYNC_DESIGN.md) is bounded independently and never overrides server revocation.

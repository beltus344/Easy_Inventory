# Phase 11 permission matrix

See [the default role table and module groupings](audit/API_READINESS.md). The eight defaults still come from src/constants/access.ts. An explicit permission array replaces the default grants.

|Action|Required authority and limit|
|---|---|
|Issue, collect, reverse|Billing write. Sales history also requires sales write for its actions. Supplier settlement requires purchases write.|
|Cash events|POS shift ownership and the matching terminal and location. No implicit transfer of custody.|
|Change inventory|Inventory write. Existing billing and purchasing workflows post related moves in the mock.|
|View financial records|Accounting access. Editing requires accounting write. Supplier and customer payment streams follow purchase and billing access.|
|Manage staff|Employees write. Staff-only editors can maintain Employee profiles. Privileged role changes require settings write in the mock.|
|Record attendance|Attendance write or self-service write for the current employee. Device actions require attendance write and simulation enabled.|
|Audit and workspace export|Settings access. The mock denies direct writes to audit rows.|
|Personal recovery|Billing write, original owner, installation and terminal. Only the original operator may retry.|
|Terminal recovery|Settings write for administrative visibility and releasing an expired lease. No ownership reassignment.|
|Stock alerts|Product access and alerts enabled. Read indicators are session-local.|

These controls provide interface behavior and development checks. Browser storage, fixtures and mock sessions cannot enforce production identity. Future Django must enforce field, actor, branch, shift, terminal and operation-level authorization on every request.

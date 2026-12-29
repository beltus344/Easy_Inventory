# Access matrix and isolation requirements

The [default grants](../../frontend/src/constants/access.ts) drive routes, links and most buttons. `R` means module read, `W` includes read and write, and a dash means no grant. Stock groups products, categories, inventory, warehouses and branches. Buying groups purchases and suppliers. Selling groups customers, billing and sales. People groups employees and attendance. Everyone has profile access. Explicit permission arrays replace default grants at sign-in.

|Role|Dashboard|Stock|Buying|Selling|POS|Accounting|People|Reports|Settings|Override|Self|
|---|---|---|---|---|---|---|---|---|---|---|---|
|Super Admin|W|W|W|W|W|W|W|W|W|Yes|–|
|Business Owner|W|W|W|W|W|W|W|W|W|Yes|–|
|Business Admin|W|W|W|W|W|W|W|W|W|Yes|–|
|Manager|R|W|W|W|W|R|W|R|–|Yes|–|
|Accountant|R|R|W|W|–|W|–|R|–|–|–|
|Inventory Manager|R|W|W|–|–|–|–|R|–|–|–|
|Cashier|R|Products R|–|W|W|–|–|–|–|–|–|
|Employee|–|–|–|–|–|–|–|–|–|–|W|

## Actions and limitations

- Issue, collect and reverse require billing write. Sales-history actions additionally require sales write. POS requires POS and billing write. A cashier can currently issue a full return. Require a decision on refund ceilings, approvals, exceptional pricing and manual invoice discounts. Price and line discount overrides use `override`. Coupons and the manual basket discount currently follow checkout access.
- Purchasing write permits supplier payment, receiving and purchase reversal. Inventory write permits counts, transfers, standalone adjustments and opening quantities. Related invoice movements can post with the corresponding document. Server commands must validate every movement independently.
- Reports require the route and the underlying data grant. Accounting aggregates require accounting read. Purchase and supplier reports follow purchasing access. Employee self-service exposes the current employee and personal punches. Attendance management includes device records. Staff writers without settings authority may maintain ordinary employee profiles.
- Settings read exposes audit, backup UI and hardware preferences. Settings write controls changes, mock installation and administrative recovery. Personal recovery requires billing write and matching ownership. No one may edit the audit stream directly. Separate backup, device, grant and audit permissions are required before real use.
- **Site isolation is incomplete.** The header is a filter. The mock still supplies site directories, and some roles receive product cost or cross-site facts for calculation. Site selection, disabled buttons, exported files and browser storage are outside a trusted authorization boundary.

## Required service behavior

Resolve the active account, installation, grant version, terminal and allowed sites server-side. Constrain lists, detail IDs, joins, searches, totals, caches, exports and jobs before serialization. Require both sites on transfers, verify warehouse parent, deny unauthorized actions even when a valid document ID is supplied and recheck stale sessions at posting. Restrict employee fields, cost, profit and audit details. Scope personal data to the authenticated employee. Record authorized overrides, access changes, denied actions, recovery and exports without private payloads. Test explicit grants, denial by direct URL and by API, cross-branch identifiers, role revocation and worker authorization.

The [permission tests](../../frontend/tests/permissions.test.ts) cover all default module grants, selected response projections, stock denials and atomicity. [Browser tests](../../frontend/tests/acceptance.e2e.ts) exercise the settings route and navigation under all eight identities. Django enforcement has not been tested.

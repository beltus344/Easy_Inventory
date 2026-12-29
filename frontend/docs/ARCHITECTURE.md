# Easy Inventory architecture plan

The repository was empty at inspection. Build a standalone React SPA in frontend/. No server, public registration, subscriptions or deployment. Use a replaceable package glyph for the product. The operator's trading identity is stored separately.

## Dependency plan
- Strict TypeScript, Vite, React, React Router for lazy route groups. Tailwind v4, locally owned shadcn/ui controls, lucide-react, Sonner and Recharts. React Hook Form with Zod validation. date-fns for display and range calculations.
- Axios with session cookies, CSRF and centralized errors. TanStack Query owns HTTP state. Development MSW worker simulates Django. Zustand owns transient navigation and session state.
- Dexie and dexie-react-hooks provide durable POS operations. vite-plugin-pwa precaches static files in production. Development and production workers use separate origins in tests.
- ESLint, TypeScript, Vitest with Testing Library and fake IndexedDB, Playwright against development and a production preview.

## Route and permission plan
Single portal at /login with /forgot-password and /reset-password. Root redirects to the authorized home. /profile is common. /unauthorized handles denied routes. All protected pages require a session. Owners, business admins and super admins have all permissions by default. The remaining roles use the following matrix. Read permission is implied by write. A separate privilege controls price changes.

|Path / capability|Manager|Accountant|Inventory Manager|Cashier|Employee|
|---|---|---|---|---|---|
|/dashboard|yes|yes|yes|yes|self service|
|/products, /categories|write|read|write|read|–|
|/inventory, /warehouses, /branches|write|read|write|–|–|
|/suppliers, /purchases|write|write|write|–|–|
|/customers|write|write|–|write|–|
|/pos|yes|–|–|yes|–|
|price override|yes|–|–|–|–|
|/billing, /sales|write|write|–|write|–|
|/accounting|read|write|–|–|–|
|/employees, /attendance|write|–|–|–|self only via /me|
|/reports|yes|yes|yes (stock only)|–|–|
|/settings|–|–|–|–|–|

Use one capability map for menus, routes, actions and mock handlers. Django must enforce all object, field, action and branch permissions independently.

## Local data design
EasyInventoryDB v2 retains the 15 v1 stores. It adds queue ownership, lease and shift indexes and an operator/date log index. See [migration and recovery](OFFLINE_ARCHITECTURE.md) and the [current permission matrix](PERMISSION_MATRIX.md). All amounts integer paise. UUID keys for client transactions and events. Indexed stores for products (sku, barcode), categories, productVariants (parent), stockBalances (location and product), customers, taxRates, priceLists, carts (operator, location and document context in the key), sales (operator, location, date), payments (document), posShifts, syncQueue (status, next retry time), syncLogs, terminalSettings and invoiceSequences. Keep mock server state separate from the client cache. Preserve pending deltas across catalog refreshes. Commit sale, sequence, payments, stock, cart removal and queue in one transaction. Acknowledgment must match the UUID. Failed sends remain retriable, conflicts require review. Never wipe pending data during a schema upgrade. The server owns final numbers, balances, validation and financial logic.

## Implemented boundaries

- src/app owns lazy route selection, the session guard, query provider, error boundary and update prompt. src/layouts adapts the shared navigation to employee and full-width register screens. The development identity selector is gated at import time and a post-build script inspects all output JavaScript.
- src/components/ui owns locally maintained shadcn/ui controls. The shared directory, table and editor provide consistent validation feedback, searching, sorting, filtering and downloads. Product variants and batches are distinct SKUs. Branch and warehouse forms share the location feature. Customer and supplier screens share a partner directory and settlement logic.
- src/hooks/useData.tsx owns the versioned workspace query and batch writes. Shared calculation functions implement tax and payment splitting, inventory movements, receiving, reversing documents and ledger projections. This project uses a snapshot for development and exposes paginated resource endpoints for later expansion.
- src/offline/repositories handles local transactions and projects unacknowledged stock changes over each incoming catalog. src/offline/sync keeps failed submissions and conflict records visible. Queue removal requires a matching installation, accepted UUID, complete sale and original tenders. Completion and the acknowledgment log commit together. No credentials or passwords enter these stores.
- src/mocks/handlers uses a separate development database for server fixtures and optimistic revision checks. Production builds require server-managed identities. Device simulation and browser print paths are isolated under src/hardware.

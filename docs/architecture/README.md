# Repository and frontend architecture

One Git root contains the application and shared documentation. The current package is self-contained in `frontend/`, including its npm scripts, lockfile, Vite configuration, public environment files and tests. Additional applications can own their own tooling alongside it. No workspace package manager is required to run this app.

## Phase 13 design

The [historical master](PROJECT_MASTER.md) is archived verbatim. Follow the [requirements review](../phase-13/REQUIREMENTS_RECONCILIATION.md) and [current decisions](ARCHITECTURE_DECISIONS.md) for precedence.

- [System boundaries](BACKEND_ARCHITECTURE.md), [Django applications](DJANGO_APP_STRUCTURE.md) and [database model](../database/DATABASE_ARCHITECTURE.md)
- [Identity and access](AUTHENTICATION_DESIGN.md), [offline processing](OFFLINE_SYNC_DESIGN.md) and [workers](REDIS_CELERY_DESIGN.md)
- [Server configuration](BACKEND_ENVIRONMENT.md), [Coolify design](COOLIFY_DESIGN.md) and [device bridge](HARDWARE_BRIDGE.md)
- [Implementation sequence](BACKEND_DEVELOPMENT_ROADMAP.md), [open decisions](../phase-13/OPEN_DECISIONS.md) and [review report](../phase-13/ARCHITECTURE_REPORT.md)

## Current tree

```text
Easy Inventory/
├── .git/                 local repository metadata
├── .editorconfig
├── .gitignore
├── AGENTS.md
├── README.md
├── docs/
│   ├── README.md
│   ├── api/
│   ├── architecture/
│   ├── backend-handoff/
│   ├── database/
│   └── phase-13/
└── frontend/             existing application
```

### Inspected frontend source

```text
frontend/src/
├── main.tsx
├── api/
├── app/
├── assets/               empty locally
├── components/
│   ├── charts/
│   ├── forms/
│   ├── shared/
│   ├── tables/
│   └── ui/
├── config/
├── constants/
├── features/
│   ├── accounting/
│   ├── attendance/
│   ├── auth/
│   ├── billing/
│   ├── branches/
│   ├── categories/
│   ├── customers/
│   ├── dashboard/
│   ├── employees/
│   ├── inventory/
│   ├── payments/
│   ├── pos/
│   ├── products/
│   ├── purchases/
│   ├── reports/
│   ├── returns/          empty locally
│   ├── sales/
│   ├── settings/
│   ├── suppliers/        empty locally
│   ├── taxation/
│   └── warehouses/       empty locally
├── hardware/
│   └── simulators/
├── hooks/
├── layouts/
├── mocks/
│   ├── fixtures/
│   └── handlers/
├── offline/
│   ├── repositories/
│   └── sync/
├── stores/
├── styles/
├── types/
└── utils/
```

The inspected tree contains 106 tracked source files at `127a01a`. Git does not preserve empty directories on a new checkout. The four empty local directories have no effect on the application.

## Review findings

**Keep the existing feature-based structure.** Eighteen feature directories contain code. The [router](../../frontend/src/app/router.tsx) uses lazy feature imports, a session and permission guard and shared workspace context. [Navigation](../../frontend/src/app/navigation.ts) defines 19 protected module paths. Shared UI, domain logic, hardware, mocks and local persistence have distinct entry points.

- Routes for warehouses and suppliers reuse [Branches](../../frontend/src/features/branches/Branches.tsx) and [Partners](../../frontend/src/features/customers/Partners.tsx) with mode props. [Billing](../../frontend/src/features/billing/Billing.tsx) owns [ReturnAction](../../frontend/src/features/billing/ReturnAction.tsx) and also provides sales history. These are deliberate reuse points. Creating duplicate screens would add maintenance work.
- [Sales transactions](../../frontend/src/features/sales/transactions.ts) use issuance, tax, cash, stock and selling-site helpers. The [offline sales repository](../../frontend/src/offline/repositories/sales.ts) reuses those posting rules. When changing a sale rule, exercise online and queued paths together.
- The [workspace hook](../../frontend/src/hooks/useData.tsx) combines a full authorized snapshot, IndexedDB projection, retry guards and mutation refresh. [Domain rows](../../frontend/src/types/domain.ts) use a string index signature. [Response validation](../../frontend/src/api/contracts.ts) checks common fields and revision plus [specific product, balance, sale and payment fields](../../frontend/src/types/models.ts). Other resource invariants remain in the workflows. A single global revision can make unrelated edits conflict. Introduce typed, versioned resource responses gradually during integration.
- The [register](../../frontend/src/features/pos/Terminal.tsx) and [sync sender](../../frontend/src/offline/sync/send.ts) both depend on the workspace contract. Preserve the transaction UUID and acknowledgment tests before changing that boundary. [Cart persistence](../../frontend/src/features/pos/useCart.ts) writes the shared draft for an operator, site and document mode. Queue leases do not serialize concurrent edits to that draft.

No source moves are needed for this preparation. See [database ownership](../database/README.md), [API transition](../api/README.md), [the proposed backend](../backend-handoff/README.md), [hardware](HARDWARE_BRIDGE.md) and [deployment](DEPLOYMENT.md).

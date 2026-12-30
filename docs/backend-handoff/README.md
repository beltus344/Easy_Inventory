# Backend handoff

**Current implementation.** See the [Django guide](../../backend/README.md) and the operations marked `x-implementation` in the [API specification](API_SPECIFICATION.yaml). The remaining Phase 12 plans below are historical proposals. The frontend remains independently runnable. Review [Phase 12 acceptance](../../frontend/docs/phase-12/FRONTEND_ACCEPTANCE_REPORT.md) and [earlier repository checks](FRONTEND_ACCEPTANCE.md) before integration planning.

## Phase 12 package

Start with the [integration plan](INTEGRATION_PLAN.md) and [OpenAPI proposal](API_SPECIFICATION.yaml). Review the [route and model inventory](DOMAIN_MODELS.md), [persistence requirements](DATABASE_REQUIREMENTS.md), [permission matrix](PERMISSION_MATRIX.md), [transaction and approval rules](TRANSACTION_RULES.md) and [offline protocol](OFFLINE_SYNC_PROTOCOL.md). The [hardware proposal](../architecture/HARDWARE_BRIDGE.md) remains separate from the web application.

## Phase 13 refinement

Use the [architecture report](../phase-13/ARCHITECTURE_REPORT.md), [application owners](../architecture/DJANGO_APP_STRUCTURE.md), [ER diagrams](../database/erd/README.md) and [contract review](../api/API_CONTRACT_REVIEW.md) for the current proposal. The earlier folder names below remain part of the Phase 12 record.

## Phase 12 suggested structure

Use one Python codebase and Django project, split into domain applications. Django REST Framework provides the HTTP boundary. The web process and Celery workers use the same domain services and release version.

```text
backend/                        proposed sibling of frontend/
├── manage.py
├── pyproject.toml
├── config/
│   ├── settings/                base, development, test, production
│   ├── urls.py
│   ├── asgi.py
│   ├── wsgi.py
│   └── celery.py
├── apps/
│   ├── identity/                users, sessions, permissions
│   ├── locations/               branches, warehouses, terminals
│   ├── catalog/                 products, variants, pricing
│   ├── inventory/               balances, movements, transfers
│   ├── partners/                customers and suppliers
│   ├── purchasing/              orders, receipts, supplier returns
│   ├── pos/                     register, shifts, checkout coordination
│   ├── billing/                 invoices, immutable snapshots, returns
│   ├── payments/                tenders, collections, refunds
│   ├── taxation/                GST calculations and rules
│   ├── accounting/              journals and periods
│   ├── workforce/               employees, attendance, device mapping
│   ├── sync/                    replay, idempotency and reconciliation
│   ├── reporting/               scoped projections and exports
│   ├── audit/                   protected change history
│   └── notifications/           delivery and read status
├── common/                      narrow shared infrastructure
└── tests/                       cross-domain and API contract tests
```

Each app can own its models, migrations, validation, application services, read queries, API serializers and views, tests and any necessary tasks. Keep business rules with the owning domain. Avoid repeating transactions in serializers, signals and workers. Calls across domains use in-process service interfaces. The modules share a PostgreSQL transaction when a single operation affects several records.

## Service responsibilities

- **Django and DRF** authenticate users, enforce object and location scope and expose versioned requests. The server recalculates financial and stock effects.
- **PostgreSQL** stores durable records, idempotency outcomes and audit references. Define constraints, locking and restoration tests with each domain.
- **Redis** can provide a private Celery broker and a bounded cache. Cache invalidation or eviction must leave financial truth intact.
- **Celery** handles work such as report generation and notifications after commit. Include retry limits, duplicate handling, failure reporting and safe replay.
- **Local devices** stay behind a separate [terminal bridge](../architecture/HARDWARE_BRIDGE.md). The server owns authorization and records business outcomes independently of hardware status.

## First integration milestone after approval

1. Confirm server-managed identity, scoped permissions, API versioning, drawer policy, numbering and recovery decisions. Review [contract migration](../api/README.md) and [data ownership](../database/README.md).
2. Prove anonymous and authenticated sessions, revocation, cross-branch denials and a read-only product list before financial writes.
3. Exercise one shift, checkout, collection, full reversal and replay through server-owned transactions. Compare receipt facts and stock, drawer and journal totals after failures and retries.
4. Validate backup restoration and client upgrades with pending sales. Use [deployment planning](../architecture/DEPLOYMENT.md) when staging is authorized. Live access depends on financial verification, device testing and release acceptance.

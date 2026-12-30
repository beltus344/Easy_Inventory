# EASY INVENTORY — FRONTEND MASTER PROMPT

# ROLE

Act as a senior frontend architect, expert React and TypeScript developer, UI/UX designer, and enterprise software engineer.

Your responsibility is to develop the complete frontend of Easy Inventory, a production-oriented Unified Inventory Management, POS & Billing System for the Indian market.

Build actual functional frontend software, not just static pages, wireframes, or a demonstration dashboard.

# 1. PROJECT OVERVIEW

Develop Easy Inventory, a unified business management application supporting:

- Retail shops
- Supermarkets
- Restaurants
- Cafes
- Wholesale businesses
- Warehouses
- Hotels
- Small and medium businesses

The application is a standalone, self-hosted business management system, NOT a SaaS platform.

Do not implement subscription plans, pricing pages, public registration, trial accounts, SaaS tenant provisioning, or subscription billing.

The application will eventually connect to a Django REST Framework backend with PostgreSQL, Redis, and Celery.

Currently, develop ONLY the frontend. Do not create a Django backend, PostgreSQL database, or Node.js backend.

## Product branding

- Official product name: Easy Inventory (use this exact capitalization).
- Product description: Unified Inventory Management, POS & Billing System.
- Suggested tagline: Simplify Inventory. Streamline Business.
- Repository/package slug: easy-inventory.
- Centralize branding in src/config/branding.ts, using validated environment configuration.
- Apply the brand consistently to login, sidebar, dashboard, browser titles, favicon, PWA manifest, install screen, documentation and application metadata.
- Keep the product brand separate from the configurable client business name and logo on invoices and receipts.
- Use a simple replaceable logo placeholder if no official logo is supplied. Do not invent an official company logo.
- For a new installation use EasyInventoryDB as the IndexedDB name. If an existing database contains records, preserve it or implement and test a safe migration; never discard pending transactions during rebranding.
- Remove obsolete product-name placeholders from user-facing screens, while preserving the descriptive project title where appropriate.

# 2. MANDATORY TECHNOLOGY STACK

Use the following technologies:

- React
- TypeScript with strict mode
- Vite
- Tailwind CSS v4
- shadcn/ui
- Lucide React
- React Router
- Zustand
- TanStack Query
- Axios
- React Hook Form
- Zod
- Dexie.js
- Dexie React Hooks
- IndexedDB
- Vite Plugin PWA
- Recharts
- Mock Service Worker (MSW)
- Sonner
- date-fns
- Vitest
- React Testing Library
- Playwright

Use stable, mutually compatible package versions. Do not introduce unnecessary dependencies.

Do not use Next.js, Firebase, Supabase, MongoDB, or a separate backend.

Do not require Docker for local frontend development.

# 3. DESIGN AND UI/UX REQUIREMENTS

Create a premium, modern, professional enterprise ERP interface.

Design requirements:

- Compact and information-dense layout.
- Clean typography and consistent spacing.
- Professional neutral color palette.
- Light and dark mode.
- Collapsible sidebar.
- Responsive header.
- Breadcrumb navigation.
- Global search interface.
- Branch selector.
- Notification panel.
- User profile dropdown.
- Online/offline connectivity indicator.
- Pending synchronization indicator.
- Reusable data tables.
- Advanced filtering and sorting.
- Pagination.
- Accessible form controls.
- Confirmation dialogs.
- Skeleton loading states.
- Empty states.
- Error states.
- Toast notifications.
- Responsive desktop, tablet, and mobile layouts.
- Touchscreen-friendly POS interface.

Avoid excessive gradients, oversized cards, unnecessary animations, inconsistent colors, and excessive whitespace.

Maintain a consistent design system across every module.

Use INR currency formatting, Indian date formats, Indian GST terminology, and Asia/Kolkata as the default business timezone.

# 4. AUTHENTICATION AND ROLE-BASED ACCESS

The application must open directly to the login page when an unauthenticated user visits the root domain.

Authenticated users should be redirected to their authorized dashboard.

Create ONE common login portal.

Support the following eight default roles:

1. Super Admin
2. Business Owner
3. Business Admin
4. Manager
5. Accountant
6. Inventory Manager
7. Cashier
8. Employee

Implement:

- Login page
- Forgot password interface
- Reset password interface
- Protected routes
- Permission-based routes
- Permission-based sidebar navigation
- Permission-based action buttons
- Unauthorized access page
- Logout functionality
- Mock authentication
- Session restoration
- User profile
- Change password interface

Use a centralized permission configuration instead of hardcoding role checks throughout components.

Provide mock user accounts for all eight roles in development mode.

Do not expose mock accounts or bypass authentication in production builds.

Do not store passwords or real authentication secrets in IndexedDB or localStorage.

Clearly document that frontend permissions are for UI behavior and that the future Django backend must independently enforce authorization.

# 5. APPLICATION LAYOUTS

Create the following layouts:

- AuthLayout
- DashboardLayout
- POSLayout
- EmployeeLayout

The DashboardLayout must contain a collapsible sidebar, header, breadcrumbs, page content, branch selector, notifications, and user menu.

The POSLayout must be optimized for fast billing, touchscreen interaction, barcode scanning, and keyboard shortcuts.

# 6. COMPLETE FRONTEND MODULES

## Dashboard

Create role-specific dashboard content including:

- Today's sales
- Monthly sales
- Total purchases
- Total products
- Available stock
- Low-stock products
- Out-of-stock products
- Total customers
- Outstanding payments
- Expenses
- Profit summaries
- Recent transactions
- Sales charts
- Purchase charts
- Payment method breakdown
- Branch-wise performance
- Date range filters

## Product Management

Implement:

- Product listing
- Add product
- Edit product
- Product details
- Product archive
- Categories
- Subcategories
- Brands
- Units
- SKU
- Barcode
- Product images
- Purchase price
- Selling price
- Wholesale price
- GST rate
- HSN/SAC
- Product variants
- Batch tracking
- Expiry tracking
- Minimum stock level
- Product import/export interfaces

## Inventory Management

Implement:

- Stock overview
- Stock movements
- Stock in
- Stock out
- Stock adjustments
- Opening stock
- Stock transfers
- Low-stock alerts
- Damaged stock
- Wastage
- Stock valuation
- Inventory history
- Inventory audit
- Batch and expiry tracking

## Warehouse and Branch Management

Implement:

- Branch listing
- Branch creation and editing
- Warehouse listing
- Warehouse creation and editing
- Warehouse-wise stock
- Stock transfer requests
- Transfer approvals
- Transfer history

## Purchase Management

Implement:

- Purchase orders
- Purchase invoices
- Goods receiving
- Purchase returns
- Purchase history
- Supplier payments
- Purchase tax summaries
- Purchase order details

## Supplier Management

Implement:

- Supplier listing
- Supplier creation and editing
- GSTIN
- Contact details
- Supplier ledger
- Purchase history
- Outstanding payments
- Supplier payment history

## Customer Management

Implement:

- Customer listing
- Customer creation and editing
- Contact information
- GSTIN
- Customer ledger
- Purchase history
- Outstanding balances
- Customer-specific pricing

## POS System

Build a complete functional POS frontend.

Include:

- Product search
- Barcode input
- Keyboard-wedge scanner support
- Product grid
- Category filters
- Shopping cart
- Quantity controls
- Price override with permission
- Discounts
- Coupons
- Customer selection
- GST calculations
- Cash payments
- UPI payments
- Card payments
- Split payments
- Hold cart
- Resume cart
- Cancel cart
- Checkout
- Receipt preview
- Thermal receipt layout for 58mm and 80mm
- Cashier shift opening
- Cashier shift closing
- Cash reconciliation
- Sales history
- Returns and refunds
- Keyboard shortcuts
- Full-screen mode
- Offline checkout
- Pending synchronization status

Use mock payment processing only. Never represent a simulated payment as a verified real payment.

## Billing System

Implement:

- Invoice listing
- Create invoice
- Invoice details
- GST invoices
- Normal invoices
- Quotations
- Proforma invoices
- Credit notes
- Debit notes
- Sales receipts
- Invoice preview
- A4/A5 printable layouts
- Invoice reprinting
- Payment history
- Outstanding balances
- CGST, SGST, and IGST presentation
- Tax-inclusive and tax-exclusive pricing

## Accounting and Finance

Implement:

- Income
- Expenses
- Cashbook
- Bank accounts
- Chart of accounts
- Journal entries
- General ledger
- Customer ledger
- Supplier ledger
- Accounts payable
- Accounts receivable
- Profit and loss
- Balance sheet
- Cash flow reports

All financial reports must be clearly based on mock data until connected to validated backend accounting logic.

## Employee Management

Implement:

- Employee listing
- Employee profiles
- Employee creation and editing
- Departments
- Designations
- Employee status
- Role assignment
- Attendance history
- Working hours
- Employee self-service dashboard

## Biometric Attendance

Implement frontend interfaces for:

- Biometric device listing
- Device configuration
- Employee-device mapping
- Attendance logs
- Check-in and check-out
- Late arrival
- Early departure
- Working hours
- Attendance reports
- Device synchronization status
- Simulated biometric events

Do not claim actual biometric hardware integration has been completed.

## Reports and Analytics

Implement:

- Sales reports
- Purchase reports
- Inventory reports
- Stock valuation
- Warehouse reports
- GST reports
- Customer reports
- Supplier reports
- Expense reports
- Financial reports
- Attendance reports
- Cashier reports
- Date filters
- Branch filters
- Export interfaces

## Settings

Implement:

- Business profile
- Business logo
- GST configuration
- Branch settings
- Warehouse settings
- User management
- Roles and permissions
- Invoice settings
- Printer settings
- Barcode settings
- Payment settings
- Hardware settings
- Notification settings
- Appearance settings
- Offline synchronization settings
- Audit log interface
- Backup settings interface

# 7. FRONTEND ARCHITECTURE

Use a feature-based folder structure.

frontend/
  public/
  src/
    app/
      App.tsx
      router.tsx
      providers.tsx
    assets/
    components/
      ui/
      shared/
      forms/
      tables/
      charts/
    layouts/
    features/
      auth/
      dashboard/
      products/
      categories/
      inventory/
      warehouses/
      branches/
      purchases/
      suppliers/
      customers/
      pos/
      sales/
      billing/
      payments/
      returns/
      taxation/
      accounting/
      employees/
      attendance/
      reports/
      settings/
    api/
      client.ts
      endpoints.ts
      interceptors.ts
    offline/
      database.ts
      types.ts
      repositories/
      sync/
    hardware/
      bridgeClient.ts
      printer.ts
      barcode.ts
      cashDrawer.ts
      simulators/
    mocks/
      handlers/
      fixtures/
      browser.ts
    stores/
    hooks/
    types/
    utils/
    constants/
    config/
    styles/
    main.tsx
  tests/
  docs/
  .env.example
  .gitignore
  package.json
  vite.config.ts
  tsconfig.json
  README.md

Each feature should contain its own pages, components, hooks, API functions, validation schemas, and TypeScript types where appropriate.

Do not create unnecessarily large components or put all application logic inside App.tsx.

# 8. INDEXEDDB AND OFFLINE ARCHITECTURE

Use Dexie.js to create a versioned IndexedDB database.

Create object stores for:

- Products
- Categories
- Product variants
- Stock balances
- Customers
- Tax rates
- Price lists
- Carts
- Sales
- Payments
- POS shifts
- Sync queue
- Sync logs
- Terminal settings
- Invoice sequences

Implement:

- Database initialization
- Schema versioning
- Local repositories
- Product catalog caching
- Offline cart persistence
- Offline sales persistence
- Unique transaction IDs
- Atomic local transactions
- Pending synchronization queue
- Retry management
- Synchronization error handling
- Conflict status
- Manual synchronization
- Automatic synchronization when the API becomes available

Use UUIDs for offline-generated transaction identifiers.

Do not delete pending transactions until a successful server acknowledgment is received.

Do not overwrite pending local stock changes when refreshing the server catalog.

Use integer paise for monetary amounts or a documented precise decimal representation.

The backend will eventually be authoritative for financial calculations, inventory balances, invoice numbering, and transaction validation.

Use mock synchronization endpoints during frontend development.

# 9. PWA REQUIREMENTS

Configure Vite Plugin PWA.

Implement:

- Web application manifest
- Service worker
- Application icons
- Installable application
- Offline application shell
- Offline fallback page
- Static asset caching
- Application update notification
- Safe service worker update handling

Do not cache authentication responses or sensitive API responses indiscriminately.

Do not interrupt an active POS transaction when applying a service worker update.

Test offline application loading using a production build and preview server.

# 10. API INTEGRATION ARCHITECTURE

The future backend will use Django REST Framework.

All APIs must use a centralized Axios client.

The base API URL must come from environment variables.

Use TanStack Query for server state.

Use MSW to simulate backend API responses during development.

Do not scatter hardcoded mock arrays across UI components.

Create realistic mock API handlers supporting:

- GET
- POST
- PATCH
- DELETE
- Pagination
- Filtering
- Sorting
- Validation errors
- Authentication errors
- Permission errors
- Server errors

Create TypeScript request and response interfaces.

Use API paths under /api/v1/.

Switching from mock APIs to the real Django backend should require minimal changes to configuration and API contracts, not a redesign of components.

Document all proposed API endpoints in docs/API_CONTRACTS.md.

# 11. HARDWARE INTEGRATION

Create a hardware abstraction layer for future integration with a local hardware bridge.

Support simulated interfaces for:

- Thermal printers
- A4/A5 printers
- Barcode scanners
- Cash drawers
- Biometric attendance devices
- Weighing scales

Provide functional print previews and browser printing.

Keep simulated hardware clearly distinguishable from actual hardware.

Do not attempt to connect to real local hardware automatically without explicit configuration.

# 12. ENVIRONMENT VARIABLES

Create a documented .env.example file containing:

VITE_APP_NAME="Easy Inventory"
VITE_APP_SHORT_NAME="Easy Inventory"
VITE_APP_DESCRIPTION="Unified Inventory Management, POS & Billing System"
VITE_APP_VERSION=1.0.0
VITE_APP_ENV=development
VITE_API_BASE_URL=/api/v1
VITE_ENABLE_MOCK_API=true
VITE_ENABLE_OFFLINE=true
VITE_ENABLE_PWA=true
VITE_ENABLE_HARDWARE_SIMULATION=true
VITE_HARDWARE_BRIDGE_URL=http://127.0.0.1:8765
VITE_DEFAULT_CURRENCY=INR
VITE_DEFAULT_LOCALE=en-IN
VITE_DEFAULT_TIMEZONE=Asia/Kolkata

Create a typed environment configuration module at src/config/env.ts with Zod validation. Create .env.example, .env.development and .env.production with appropriate defaults. Use /api/v1 as the initial API base URL; document how to configure the actual Django endpoint later. No external credentials or API keys are required for frontend development. Ensure PWA metadata uses the same branding configuration at build time. Document all variables in README.md.

Remember that all VITE_ variables are publicly visible in the frontend build. Never put private API keys, passwords, database credentials, JWT signing secrets, or payment gateway secret keys in these variables.

Mock API and hardware simulation must be disabled by default for production deployment.

# 13. CODE QUALITY AND SECURITY

Follow these mandatory rules:

- Strict TypeScript.
- Avoid unnecessary use of any.
- Reusable components.
- Centralized constants.
- Consistent naming conventions.
- Accessible HTML.
- Responsive design.
- Proper error handling.
- Form validation.
- Lazy-loaded feature routes.
- Error boundaries.
- No hardcoded production URLs.
- No hardcoded production credentials.
- No exposed private secrets.
- No fake successful operations.
- No unnecessary dependencies.
- No broken navigation.
- No unfinished buttons without an explanation.
- No duplicate business logic.
- No silent failure of IndexedDB transactions.

Every functional form must have validation, submission handling, success feedback, and error feedback.

# 14. TESTING

Create tests for:

- Login flow
- Protected routes
- Role-based navigation
- Permission checks
- Product creation and editing
- POS cart calculations
- Discounts and tax presentation
- Offline sale persistence
- IndexedDB transactions
- Synchronization retries
- Duplicate transaction prevention behavior
- Responsive layouts
- Invoice and receipt previews

Run TypeScript checking, linting, unit tests, and the production build after every major implementation phase.

# 15. DEPLOYMENT

Prepare the frontend for deployment through Coolify on an existing VPS.

The application must support:

- npm ci
- npm run dev
- npm run build
- npm run preview
- Production output directory: dist/
- SPA routing fallback to index.html
- HTTPS
- Environment-based API configuration

Do not deploy automatically.

Provide deployment instructions in docs/DEPLOYMENT.md.

# 16. DEVELOPMENT EXECUTION PLAN

Do not generate the entire application in one uncontrolled operation.

First inspect the existing workspace and preserve existing working files.

Create an implementation plan and divide development into the following phases:

Phase 1: Project initialization, dependencies, folder structure, environment configuration, design system.

Phase 2: Authentication, permissions, routing, layouts, mock accounts.

Phase 3: Dashboard, reusable data tables, forms, filters, shared components.

Phase 4: Products, categories, inventory, warehouses, branches.

Phase 5: Suppliers, purchases, customers.

Phase 6: POS, billing, invoices, receipts, returns, payments.

Phase 7: IndexedDB, offline workflows, synchronization, PWA.

Phase 8: Accounting, employees, biometric interfaces.

Phase 9: Reports, settings, hardware simulation.

Phase 10: Testing, performance optimization, documentation, production build.

Design the offline database and API abstractions during Phase 1, even though the complete offline workflows will be implemented later.

Maintain a docs/IMPLEMENTATION_PROGRESS.md file containing completed tasks, pending tasks, known issues, technical decisions, and test results.

At the end of each phase:

1. Run the relevant tests.
2. Run TypeScript checking.
3. Run linting.
4. Verify the production build.
5. Fix discovered errors.
6. Update implementation documentation.
7. Summarize completed functionality and remaining limitations.

Do not mark any phase as completed unless its acceptance criteria have been satisfied.

# 17. FIRST ACTION

Inspect the current repository.

Create the architecture plan, folder structure, dependency plan, route map, permission matrix, mock API contracts, IndexedDB schema, and implementation checklist.

Then begin Phase 1.

Continue phase by phase while maintaining consistent architecture.

Do not implement a backend. Do not deploy. Do not change the mandatory technology stack without explaining the reason and obtaining approval.

The final objective is a complete, professional, functional, offline-capable Easy Inventory frontend ready to integrate with the future Django REST Framework backend.
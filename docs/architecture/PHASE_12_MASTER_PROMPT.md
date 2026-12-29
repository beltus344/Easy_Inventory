# EASY INVENTORY — PHASE 12

## Final Frontend Acceptance and Backend Integration Readiness

Act as a senior enterprise software architect, frontend engineer, ERP specialist, POS systems engineer, security reviewer, UI/UX designer, and quality assurance lead.

Repository preparation has been reviewed and approved. You are authorized to proceed with Phase 12.

Save this complete prompt as:

docs/architecture/PHASE_12_MASTER_PROMPT.md

Use it together with AGENTS.md, the original project requirements, Phase 11 documentation, and the previously approved Phase 12 instructions.

## 1. Approved Baseline

- Baseline commit: 5bf1c51
- Original branch: main
- Tracked files: 195
- Unit tests: 63 passing
- Browser tests: 18 passing
- Total automated tests: 81 passing
- IndexedDB: EasyInventoryDB version 2
- Production build: Passing
- Repository architecture: Monorepo
- Application name: Easy Inventory
- Application model: Standalone, self-hosted, non-SaaS
- Future deployment: Coolify VPS

Preserve all existing working functionality and user modifications.

If Phase 12 work has already started, inspect the current progress and continue from the appropriate stage. Do not repeat completed work unnecessarily.

## 2. Mandatory Restrictions

- Do not recreate the frontend.
- Do not implement the Django backend.
- Do not initialize PostgreSQL, Redis, or Celery.
- Do not deploy the application.
- Do not introduce SaaS functionality.
- Do not change the existing technology stack unnecessarily.
- Do not weaken or remove existing tests.
- Do not expose credentials.
- Do not automatically push changes to GitHub.
- Do not rewrite Git history.
- Do not fabricate verification results.
- Do not claim simulated operations are real integrations.
- Use English throughout.

## 3. Requirement Traceability

Compare the actual application against every requirement in the original Easy Inventory master prompt.

Classify each requirement as:

- Implemented and tested.
- Implemented but untested.
- Partially implemented.
- Missing.
- Backend-dependent.
- Hardware-dependent.
- Requires approved financial policy.
- Deferred industry extension.

Include relevant source paths, test references, missing functionality, and acceptance criteria.

Do not classify a feature as complete merely because its page exists.

Prioritize retail and supermarket functionality.

## 4. Runtime and Repository Stability

- Verify the currently installed Node.js and npm versions.
- Select and pin a supported Node.js LTS version compatible with the existing dependencies.
- Document runtime requirements.
- Investigate existing build warnings.
- Avoid unnecessary dependency upgrades.
- Preserve the approved Git baseline.
- Use a dedicated Phase 12 feature branch if appropriate.
- Review tracked files for accidentally embedded secrets.
- Report sensitive findings without printing secret values.
- Verify Git exclusions and environment configuration.

## 5. First-Time Business Setup

Verify whether an initial business configuration workflow exists.

If missing, implement a backend-ready mock setup wizard covering:

- Business legal and display names.
- Business logo.
- Business type.
- Address and contact information.
- GST registration and GSTIN.
- State and financial year.
- Currency and timezone.
- Initial branch and warehouse.
- Initial POS terminal.
- Payment preferences.
- Receipt and invoice preferences.
- Initial owner configuration interface.
- Setup completion status.

Do not introduce public registration or SaaS onboarding.

The future Django backend must control actual installation setup and owner account creation.

## 6. Product and Inventory Acceptance

Verify existing functionality for:

- Products and categories.
- Subcategories and brands.
- Product variants.
- Multiple barcodes.
- SKU uniqueness.
- MRP.
- Purchase, selling, and wholesale prices.
- HSN/SAC.
- Tax-inclusive and tax-exclusive pricing.
- Units and unit conversions.
- Weighted products.
- Batch and expiry tracking.
- Serial numbers where applicable.
- Minimum stock and reorder levels.
- Physical stock counting.
- Stock adjustments.
- Damaged stock.
- Warehouse transfers.
- Product archive restrictions.
- Product price history.

Implement missing frontend functionality where consistent with the approved project scope.

Do not invent inventory costing, stock allocation, or accounting policies.

## 7. Barcode Label Printing

Verify or implement:

- Product selection.
- Existing barcode selection.
- Label quantity.
- Product name.
- SKU.
- MRP and selling price.
- Configurable label dimensions.
- Print preview.
- Browser printing.
- Bulk label printing.

Validate barcode formats.

Do not generate invalid EAN or UPC identifiers.

Justify any additional dependency before introducing it.

Physical label printer compatibility remains subject to hardware testing.

## 8. Purchase and Supplier Workflows

Verify the complete workflow:

Purchase order → Approval → Goods receiving → Inventory update → Purchase invoice → Supplier payable → Supplier payment → Purchase return.

Test:

- Partial goods receiving.
- Over-receiving restrictions.
- Duplicate receiving prevention.
- Purchase discounts.
- GST presentation.
- Supplier outstanding balances.
- Supplier statements.
- Purchase history.
- Batch and expiry information.

Ensure related mock records remain consistent.

## 9. POS and Financial Acceptance

Verify complete POS workflows, including:

- Cashier shift opening.
- Product search.
- Exact barcode scanning.
- Product variants.
- Quantity changes.
- Weighted quantities.
- Discounts.
- Customer selection.
- Cash payments.
- Simulated UPI and card payments.
- Split payments.
- Credit sales.
- Hold and resume carts.
- Checkout.
- Receipt and invoice generation.
- Stock deduction.
- Sales history.
- Returns and refunds.
- Outstanding invoice collections.
- Cash reconciliation.
- Shift closing.

Test financial edge cases:

- Monetary precision.
- GST rounding.
- Line-level discounts.
- Invoice-level discounts.
- Tax-inclusive pricing.
- Tax-exclusive pricing.
- Split payment allocation.
- Cash refunds.
- Credit sales.
- Historical invoice immutability.
- Inventory valuation consistency.

Verify that dashboard, inventory, sales, billing, and payment records remain consistent.

Do not implement unapproved partial refund allocation rules.

Document financial policies requiring professional accounting approval.

## 10. Billing and Document Management

Verify the following interfaces:

- GST invoices.
- Normal invoices.
- Quotations.
- Proforma invoices.
- Credit notes.
- Debit notes.
- Sales receipts.
- Purchase invoices.
- Delivery challans where applicable.

Test:

- A4 printing.
- A5 printing.
- 58mm thermal receipt layout.
- 80mm thermal receipt layout.
- Print margins.
- Multi-page invoices.
- Long product names.
- Long customer addresses.
- Business logo placement.
- Tax summaries.
- Discounts.
- Outstanding balances.
- Historical document reprinting.

Mock documents must remain clearly distinguishable from authoritative production documents.

Do not claim statutory GST compliance.

## 11. Import and Export

Verify or implement:

- Product CSV import.
- Downloadable import templates.
- Import preview.
- Required field validation.
- Duplicate SKU detection.
- Invalid price and quantity detection.
- Row-level error reporting.
- Import confirmation.
- Product CSV export.
- Inventory CSV export.
- Sales CSV export.
- Purchase CSV export.
- Customer and supplier statement export.

Prevent spreadsheet formula injection.

Avoid silent partial imports.

Support XLSX only if already available or an additional dependency is approved.

Large production imports and exports will eventually use Django and Celery.

## 12. Offline Stress and Recovery Testing

Test IndexedDB, synchronization, and PWA behavior under the following conditions:

- Network disconnection during checkout.
- Network disconnection during synchronization.
- Lost server acknowledgment.
- Repeated synchronization attempts.
- Browser refresh during checkout.
- Browser closure during synchronization.
- Multiple browser tabs.
- Authentication expiration.
- Branch switching.
- Operator switching.
- Terminal switching.
- Logout with pending transactions.
- Storage quota failures.
- Duplicate recovery file import.
- Invalid recovery file import.
- IndexedDB schema migration.
- Application update with active cart.
- Application update with pending sales.
- Conflicting product prices.
- Conflicting stock balances.

Use controlled simulations for backend-dependent scenarios.

Preserve pending transactions until an appropriate acknowledgment or authorized recovery process is completed.

Do not use destructive database resets as normal recovery.

Verify backward compatibility with existing EasyInventoryDB version 2 records.

Document which scenarios require actual backend and multi-terminal testing.

## 13. Security and Permissions

Audit all eight default roles:

1. Super Admin.
2. Business Owner.
3. Business Admin.
4. Manager.
5. Accountant.
6. Inventory Manager.
7. Cashier.
8. Employee.

Verify:

- Route permissions.
- Navigation permissions.
- Action permissions.
- Branch restrictions.
- Warehouse restrictions.
- Employee data visibility.
- Financial report visibility.
- Refund permissions.
- Discount override permissions.
- Stock adjustment permissions.
- Backup and recovery permissions.
- Hardware configuration permissions.
- Audit log visibility.

Test direct URL access.

Review localStorage, sessionStorage, IndexedDB, Cache Storage, and production JavaScript bundles.

Verify production mock authentication cannot be enabled through ordinary client-side configuration, URL parameters, or browser storage.

Clearly document that authoritative authorization requires Django.

## 14. UI/UX and Accessibility

Review every existing application route.

Verify:

- Easy Inventory branding.
- Typography.
- Alignment and spacing.
- Form labels and validation.
- Dialog behavior.
- Keyboard navigation.
- Visible focus indicators.
- Screen reader labels.
- Light and dark themes.
- Loading states.
- Empty states.
- Error states.
- Disabled states.
- Mobile navigation.
- Touchscreen controls.
- Responsive tables.
- Global search.
- Notifications.
- Breadcrumbs.
- Browser titles.
- Favicon.
- PWA application icons.

Test viewport widths:

- 360px.
- 390px.
- 768px.
- 1024px.
- 1440px.
- 1920px.

Maintain a professional, human-designed enterprise interface.

Preserve the existing design system and avoid unnecessary visual redesigns.

Capture updated screenshots of major modules.

## 15. Performance Testing

Create isolated synthetic test datasets containing:

- 10,000 products.
- 50,000 sales records.
- 5,000 customers.
- 1,000 suppliers.
- Multiple branches and warehouses.
- Large stock movement histories.

Do not replace existing user data.

Measure:

- Initial application loading.
- Dashboard rendering.
- Product search.
- Barcode lookup.
- POS cart responsiveness.
- IndexedDB query performance.
- Large table rendering.
- Filtering and pagination.
- Memory usage where measurable.
- Production bundle size.

Optimize verified bottlenecks using indexed queries, pagination, lazy loading, and virtualization where appropriate.

Document actual measurements, test environment, and limitations.

## 16. Industry Feature Matrix

Review requirements for:

- Retail.
- Supermarkets.
- Restaurants.
- Cafes.
- Wholesale businesses.
- Warehouses.
- Hotels.

Identify shared functionality and industry-specific requirements.

Prioritize retail and supermarket acceptance.

Document future extensions such as:

- Restaurant table management.
- Kitchen order tickets.
- Kitchen display systems.
- Menu modifiers.
- Dine-in and takeaway.
- Wholesale price tiers.
- Warehouse bin management.
- Hotel room-linked billing.

Do not build major industry extensions without approval.

## 17. TypeScript Domain Models

Review existing generic domain records.

Prepare explicit, strongly typed domain models for:

- Users and permissions.
- Business configuration.
- Branches.
- Warehouses.
- Products and variants.
- Inventory balances.
- Stock movements.
- Suppliers.
- Purchases.
- Customers.
- Sales.
- POS shifts.
- Invoices.
- Payments.
- Returns.
- Accounting.
- Employees.
- Attendance.
- Hardware devices.
- Synchronization transactions.

Preserve compatibility with existing frontend functionality and stored records.

Avoid unnecessary breaking changes.

## 18. Django Backend Handoff

Prepare a complete integration package for the future backend:

- Python.
- Django.
- Django REST Framework.
- PostgreSQL.
- Redis.
- Celery.

Do not implement these services yet.

Prepare:

- Frontend route inventory.
- API endpoint inventory.
- Request and response schemas.
- TypeScript domain model inventory.
- Entity relationship requirements.
- Permission matrix.
- Branch and warehouse isolation rules.
- POS transaction lifecycle.
- Purchase transaction lifecycle.
- Payment lifecycle.
- Invoice lifecycle.
- Return and refund lifecycle.
- Offline synchronization protocol.
- Idempotency requirements.
- Conflict response format.
- Error response format.
- Pagination format.
- Filtering and sorting requirements.
- Monetary precision conventions.
- Date and timezone conventions.
- Audit event requirements.
- Hardware bridge contracts.

Analyze existing whole-workspace API updates.

Document:

- Stale-write risks.
- Concurrent update risks.
- Data overwrite risks.
- Scalability limitations.
- Resource-specific API transition strategy.
- Atomic backend transaction boundaries.

Create a proposed OpenAPI specification and validate it against existing frontend API usage.

Clearly distinguish proposed contracts from implemented endpoints.

Do not replace the working mock API architecture in one uncontrolled refactor.

## 19. Repository and Coolify Preparation

Verify:

- Root AGENTS.md.
- Root README.md.
- Root and frontend .gitignore files.
- Package lock file.
- Environment examples.
- Development configuration.
- Production configuration.
- Build and test scripts.
- SPA routing fallback.
- Coolify deployment documentation.
- HTTPS requirements.
- PWA production configuration.

Do not deploy anything.

Do not introduce Docker requirements for local development.

## 20. Final Verification

Run all available verification commands, including:

- npm run lint
- npm run typecheck
- npm run test
- npm run build
- npm run check
- npm run e2e
- Formatting checks
- Git whitespace validation
- Production credential leak checks

Preserve the existing 81 passing tests.

Add regression tests for newly discovered defects and newly implemented functionality.

Record actual results, warnings, and environmental limitations.

## 21. Required Documentation

Create or update the following files under frontend/docs/phase-12/:

- FRONTEND_ACCEPTANCE_REPORT.md
- REQUIREMENT_TRACEABILITY_MATRIX.md
- FEATURE_GAP_REPORT.md
- PERFORMANCE_REPORT.md
- SECURITY_REVIEW.md
- OFFLINE_STRESS_TEST_REPORT.md
- INDUSTRY_FEATURE_MATRIX.md
- FINAL_TEST_REPORT.md
- REMAINING_LIMITATIONS.md

Save updated screenshots under:

frontend/docs/phase-12/screenshots/

Create the shared backend handoff package under the existing root docs/backend-handoff/ directory:

- API_SPECIFICATION.yaml
- DOMAIN_MODELS.md
- DATABASE_REQUIREMENTS.md
- PERMISSION_MATRIX.md
- TRANSACTION_RULES.md
- OFFLINE_SYNC_PROTOCOL.md
- INTEGRATION_PLAN.md

Update the existing documentation index and implementation progress.

Avoid duplicate documentation across root and frontend directories.

## 22. Final Acceptance Report

Provide a consolidated technical report containing:

- Original baseline.
- Completed tasks.
- Newly discovered defects.
- Fixed defects.
- Missing features implemented.
- Deferred features.
- Modified files.
- Added dependencies, if any.
- IndexedDB schema changes.
- Migration results.
- Performance measurements.
- Security findings.
- Updated automated test counts.
- Actual verification results.
- Backend handoff readiness.
- Remaining production blockers.

Classify the frontend as one of:

- Accepted for backend integration.
- Conditionally accepted for backend integration.
- Not accepted.

Explain the decision using actual evidence.

Frontend acceptance does not mean production approval.

## 23. Execution and Stop Condition

Inspect the existing repository and previous documentation.

Identify Phase 12 tasks already completed and avoid repeating them.

Create a prioritized implementation plan.

Complete the remaining frontend acceptance tasks in controlled stages.

Run relevant verification commands after each stage.

Stop when Phase 12 is complete and provide the consolidated report.

Do not automatically begin Phase 13.

Do not implement the backend.

Do not deploy the application.

Wait for explicit approval before proceeding to PostgreSQL database architecture and Django development.

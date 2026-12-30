# Entity relationship diagrams

Start at **01** for the business and transaction spine. Each view shows a small set of connected entities. Read the label from the child as the FK field referencing the parent. Each solid box lists the primary key, participating foreign keys and one representative attribute if available. Views numbered 12 supplement the module diagrams with cross-module references. Taken together the views cover every foreign key. For the complete graph, see the [FK register](RELATIONSHIPS.md) and [dictionary](../DATA_DICTIONARY.md). The sources use Mermaid ER notation. Open an SVG separately for full-size text.

A double bar at an end means exactly one, a circle plus bar zero or one, and a circle plus crow’s foot zero or more. A nullable FK puts the optional marker at the parent. An independently unique FK constrains the child count. The relationship strokes indicate references, without cascade ownership. See [enforcement](../DATABASE_CONSTRAINTS.md) for business conditions the notation cannot express.

|View|Rendered|Source|
|---|---|---|
|01 · Installation and posting backbone|[SVG](01-system.svg)|[Mermaid](01-system.mmd)|
|02 · Authentication and authorization|[SVG](02-identity.svg)|[Mermaid](02-identity.mmd)|
|02 · Access across locations|[SVG](02-scope.svg)|[Mermaid](02-scope.mmd)|
|03 · Business, branches and warehouses|[SVG](03-sites.svg)|[Mermaid](03-sites.mmd)|
|03 · Configuration and invoice numbering|[SVG](03-series.svg)|[Mermaid](03-series.mmd)|
|04 · Products, variants, units and codes|[SVG](04-catalog.svg)|[Mermaid](04-catalog.mmd)|
|04 · Pricing and stock identity|[SVG](04-prices.svg)|[Mermaid](04-prices.mmd)|
|04 · Inventory movement ledger|[SVG](04-stock.svg)|[Mermaid](04-stock.mmd)|
|04 · Physical transfer and movements|[SVG](04-transfers.svg)|[Mermaid](04-transfers.mmd)|
|04 · Posting sources and valuation|[SVG](04-sources.svg)|[Mermaid](04-sources.mmd)|
|05 · Suppliers and customers|[SVG](05-parties.svg)|[Mermaid](05-parties.mmd)|
|05 · Orders, approval and receiving|[SVG](05-purchasing.svg)|[Mermaid](05-purchasing.mmd)|
|05 · Delivery to supplier invoice matching|[SVG](05-matching.svg)|[Mermaid](05-matching.mmd)|
|06 · POS, sales and drawer|[SVG](06-pos.svg)|[Mermaid](06-pos.mmd)|
|06 · Payments and allocations|[SVG](06-payments.svg)|[Mermaid](06-payments.mmd)|
|06 · Customer and supplier returns|[SVG](06-returns.svg)|[Mermaid](06-returns.mmd)|
|07 · Billing and historical documents|[SVG](07-documents.svg)|[Mermaid](07-documents.mmd)|
|08 · Accounting and reconciliation|[SVG](08-journals.svg)|[Mermaid](08-journals.mmd)|
|08 · GST configuration and historical evidence|[SVG](08-tax.svg)|[Mermaid](08-tax.mmd)|
|09 · Employees and attendance|[SVG](09-employees.svg)|[Mermaid](09-employees.mmd)|
|09 · Device authorization and attendance inputs|[SVG](09-devices.svg)|[Mermaid](09-devices.mmd)|
|10 · Offline synchronization and recovery|[SVG](10-sync.svg)|[Mermaid](10-sync.mmd)|
|10 · Incremental feeds and checkpoints|[SVG](10-cursors.svg)|[Mermaid](10-cursors.mmd)|
|11 · Audit, jobs and notifications|[SVG](11-operations.svg)|[Mermaid](11-operations.mmd)|
|12 · Terminal authority and review|[SVG](12-authority.svg)|[Mermaid](12-authority.mmd)|
|12 · Location scope of operational work|[SVG](12-operations.svg)|[Mermaid](12-operations.mmd)|
|12 · Order approval and receiving authority|[SVG](12-receive.svg)|[Mermaid](12-receive.mmd)|
|12 · Unit and batch provenance|[SVG](12-units.svg)|[Mermaid](12-units.mmd)|
|12 · Drawer and cart ownership|[SVG](12-drawer.svg)|[Mermaid](12-drawer.mmd)|
|12 · Sales, concessions and document decisions|[SVG](12-issues.svg)|[Mermaid](12-issues.mmd)|
|12 · Count, adjustment and transfer decisions|[SVG](12-stock.svg)|[Mermaid](12-stock.mmd)|
|12 · Period closure and settlement evidence|[SVG](12-finance.svg)|[Mermaid](12-finance.mmd)|
|12 · Branch employment and attendance evidence|[SVG](12-staff.svg)|[Mermaid](12-staff.mmd)|

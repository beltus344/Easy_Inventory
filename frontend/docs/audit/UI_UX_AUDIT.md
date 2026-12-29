# Easy Inventory | Interface and accessibility review

**29 December 2026 · Chrome 159.0.8154.113 via Playwright**

The most consequential interface issues affect transaction accuracy. The register can add an unintended product, “All locations” can mask the active selling branch, and a zero sync count can coexist with a blocked shift. Address these alongside the mobile checkout layout before prioritizing cosmetic changes.

## Visual evidence

Captured locally from the running development app using disposable demo data. Desktop captures used a 1440 × 960 viewport. Mobile and tablet captures use the dimensions below. The images show specific moments in separate runs, so balances may differ from the [transaction experiment](PROJECT_STATUS_REPORT.md). No physical touch device, printer, screen reader or independent accessibility certification was involved.

|Screenshot|What to inspect|
|---|---|
|[01 · Login](screenshots/01-login.png)|Illustrated brand panel, sign-in controls and development access|
|[02 · Dashboard](screenshots/02-dashboard.png)|Metric hierarchy, sidebar, charts and location performance|
|[03 · Products](screenshots/03-products.png)|Catalog toolbar, numeric density and repeated actions|
|[04 · Inventory](screenshots/04-inventory.png)|Four headline measures and identical styling across stock states|
|[05 · POS](screenshots/05-pos.png)|Two units in one cart line, search, product tiles and checkout|
|[06 · Settings](screenshots/06-settings.png)|Long section strip and sparse business form|
|[07 · Add product](screenshots/07-add-product.png)|Three-column modal with 18 controls|
|[08 · POS on phone](screenshots/08-pos-phone.png)|390 × 844, checkout below initial viewport|
|[09 · Dark dashboard](screenshots/09-dashboard-dark.png)|Axis legibility, chart and card contrast|
|[10 · Dark Inventory on tablet](screenshots/10-inventory-tablet.png)|768 × 1024, metrics wrap into three plus one|
|[11 · Dark Products on phone](screenshots/11-products-phone.png)|375 × 812, truncated location and horizontally scrolling grid|

## Screen review

### Login and branding

The mint storefront illustration, cube mark and two-tone headline make the login page the most distinctive screen. The form has clear labels, password visibility, email-only remembering, recovery and a prominent primary action. The development role picker sits below a divider. It was absent in production preview. The theme control and release footer are unobtrusive. The left headline and illustration carry most of the brand personality. The inner workspace relies heavily on a standard cube icon and generic panels.

**Recommendation.** Retain the artwork and compact form. Preserve the mock-only separation. Give users a distinct service-unavailable message when the session server cannot be contacted. A signed-out form by itself does not explain why the previous session could not be recovered. Review default email retention for shared tills.

### Navigation, header and alerts

The white desktop sidebar groups Overview, Stock, Business and Management. Active links have a mint background, icons and text. Permissions changed the visible set as expected for the tested roles. Location, service status, pending count and account controls stay in reach. Ctrl+K opened product search. A SKU search could reach a single matching row after navigation settled. The source also handles Command+K.

- Account controls appear both in the lower sidebar and top right. The group and page labels look like breadcrumbs but are static. Make the distinction clearer and retain one predictable account entry point per layout.
- “All locations” appeared beside a POS subtitle naming Indiranagar. `src/features/pos/Terminal.tsx` falls back to the first branch. Require an explicit selling location or pin the active register site next to the total. Avoid ambiguous posting scope.
- Online reflects network state. In the operator-switch run a cashier saw zero pending but could not start a shift. Surface the terminal-level block with a recovery action while keeping other operators’ receipts private. Distinguish network, API reachability and sync state.
- The notification panel showed network status and three low-stock links. It has no persistent read state. Show the full exception count, link to a filtered inventory list and reserve prominent space for blocked work.

### Dashboard and reporting

Five financial cards, two charts, seven smaller summaries and two tables form a legible grid on desktop. The Open POS button and native date inputs are well aligned. Figures use Indian currency grouping and tabular numerals. The screen extends below the first viewport, with recent activity and location performance at the bottom.

- Today, this month, selected-period and current-stock measures share the same visual language. Group by scope or label unaffected cards so a date change is predictable. The report called “Branch performance” includes Central warehouse. Rename or filter it.
- The summary showed two low and one empty product while Inventory showed twelve low or empty location/product pairs. Name the counting unit and provide linked drill-downs. A manager should be able to reconcile these numbers without navigating by trial and error.
- Payment method bars rely on tooltips to reveal values. Add exact totals or shares, a text equivalent and keyboard-accessible detail. The trend chart draws only dates present in transactions. Confirm how inactive days should appear.

### Products, Inventory and shared tables

Tables use consistent headers, row dividers, sorting, filter controls, CSV export and pagination. Compact summaries and full tables share a useful visual vocabulary. Repeated Details, Edit and Archive controls compete for attention. Product identity and actions are far apart on narrow layouts. The current table export follows visible column formatting, so it should not be presented as an import template.

Inventory correctly labels Available, Low and Out of stock in text. All three use the same green treatment, even the zero balance for Hand Wash. Reserve green for healthy stock. Add warning and exception colors with distinct labels or icons. Put quantity, unit and location together. Offer a concise row menu and preserve the item name when scrolling.

### Forms, dialogs and Settings

The product modal uses six rows of three fields. Alignment is consistent, but high-frequency pricing and tax inputs receive the same emphasis as optional variant, parent, image and expiry data. Repeated “optional” labels increase scanning time. Blank submission produced native browser validation and focused Name. Source shows number bounds, email, telephone and GSTIN formats plus image format and size checks. Domain errors also use an alert and toast.

Group identity, pricing, tax and tracking information. Defer uncommon fields, narrow subcategory choices when a category changes and show relationship errors beside the responsible fields. Keep the primary action visible on small screens. Preserve entered values when a request fails.

Settings has 15 sections. The visible strip measured **1,167 px for 1,236 px of content**. Backup sat beyond the right edge even at desktop size. The Business pane used a single row above a large blank area. Group the sections by business, sales, devices, access and data. Use section links or a labeled selector on smaller screens. Clarify how to retrieve a snapshot and which data it excludes. The current Users section links to staff profiles, and Hardware offers simulations.

### Register and touch use

The desktop register keeps the cart alongside a six-column product grid. Prices and totals are strong, the search field is easy to locate and the F2 and F4 hints worked. A basket with one SKU and two units showed “Cart (1)”. Clarify line count versus units. All desktop tiles used the same package glyph, including products with no stock. Prioritize SKU, pack size and availability over decorative repetition.

|Priority|Measured or observed issue|Suggested acceptance test|
|---|---|---|
|High|Entering `8901234567` returned 15 matches and Enter added Basmati Rice. The full barcode selected the correct item.|Only an exact active barcode auto-adds. Several text matches require explicit selection. No first-match fallback for partial scans.|
|High|At 390 × 844 the checkout button began at y ≈ 1,063 px. The product list also scrolls independently. Category choices extend beyond the visible strip.|Keep current total and a checkout or cart action visible during product selection, including with a long basket. Test portrait mode with the on-screen keyboard.|
|High|Increase measured about 31.5 × 31.5 px and Remove 16 × 16 px. A zero-stock product resembles available stock.|Aim for at least 44 × 44 CSS px for frequent POS controls as a design target. Make removal deliberate and give immediate feedback or undo. Indicate unavailability before selection.|
|Medium|Desktop offers a clear simulated payment warning during tender. Queue state and the difference between local save and successful replay are less prominent.|Display local, acknowledged and conflict states on receipts and history. Never present a simulated tender as verified.|

## Responsive behavior and accessibility

**Observed.** There was no page-level horizontal overflow in the eleven captures. The supplied 375 px test also traversed all 18 Super Admin pages. Internal overflow remains important. The phone product table had **349 px visible for 938 px of content**. Only name, SKU and part of barcode appeared initially. Price, quantity and actions required scrolling. The top location selector was truncated and online status reduced to a dot. The tablet Inventory metrics formed a 3+1 grid. Use a dedicated narrow list with price, quantity and actions, a 2×2 tablet grid and a persistent readable location indicator.

**Typography and palette.** `src/styles/base.css` loads local Inter Variable with 14 px base text and tabular figures. Table text measured 13 px. Navy, teal and muted blue-gray are consistent across light surfaces and dark panels. Small table actions, group headings and axis text are harder to scan on touch displays. Dark mode switches primary text and panels successfully but misses some chart defaults.

**Measured contrast.** A 12 px dark-dashboard axis label used `#666666` over `#192531`, approximately **2.71:1**, below the [W3C normal-text contrast target of 4.5:1](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Use theme tokens for chart ticks and legends, then measure both themes. A complete WCAG evaluation remains outstanding.

**Keyboard and assistive technology.** F2, F4, Ctrl+K and Escape were exercised. Closing Add product via Escape returned focus to BODY. Restore focus to the invoking control. `src/components/ui/dialog.tsx` uses a Radix title and labeled close button, with the description association disabled. Associate consequential confirmations with descriptions. `src/components/shared/Common.tsx` uses pressed buttons for tab-like groups. Make button group labels explicit or implement complete tab semantics with keyboard navigation. Add product names to repeated action labels and announce changed results, cart totals and sync status. Test the mobile drawer, focus order, full keyboard checkout, zoom and screen readers before sign-off.

## Loading, empty and failure states

|State|Current evidence|Improvement|
|---|---|---|
|Startup and loading|Source shows opening text, generic skeletons for route and query loading, and disabled Saving controls.|Use context-specific placeholders and an accessible busy state. Explain slow initial synchronization.|
|Empty search|Observed “No matching records”. Chart code has separate no-transaction and no-collection messages.|Distinguish no data, no access and no filter matches. Offer Clear filters or a permitted first action.|
|Form error|Native blank-field validation observed. Auth uses Zod and form errors. Generic domain failures can appear at the bottom and as toasts.|Tie errors to fields, summarize multiple errors and preserve focus.|
|Service error|Source provides workspace retry, cart restore retry, fallback reload and sign-in failure messages.|Separate invalid credentials, session expiry, outage and local storage failure. Identify when retry is safe.|
|Offline and conflicts|Observed a retained pending item, owner retry and a different user blocked with zero visible items.|Show blocking scope, last successful contact and a privacy-preserving handover path. Avoid relying only on transient toasts.|

The immediate design work should start with location, scan certainty, sync state, touch targets and checkout visibility. Follow with table priorities, accessible dialogs, status colors and chart readability. Brand refinements can follow those functional changes.

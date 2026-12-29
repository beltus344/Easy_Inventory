# Performance measurements

29 December 2026. [Benchmark source](../../scripts/benchmark.mjs). From `frontend/` run `node scripts/benchmark.mjs` after setup. It starts Vite on loopback port 5196, uses a temporary Chrome profile, closes both and prints JSON. The benchmark avoids user data and does not require a backend.

## Workload and observations

Apple M1, macOS arm64, Node 26.15.1, npm 11.21.3, headless Chrome 159.0.8154.113, 1440 × 950. The fixture creates 10,000 products, 50,000 sales, 50,000 payment rows, 5,000 customers, 1,000 suppliers, 50,000 movements and 40,000 balances across two branches and two warehouses. The workspace is synthetic and not a balanced set of accounts. Sizes exercise lists, joins and renders.

|Elapsed milliseconds unless noted|First run|Second run|
|---|---:|---:|
|Fresh navigation to available login selector|1480.5|1458.8|
|Login to seeded dashboard|897.3|903.8|
|Large workspace structural and domain validation|226.1|218.7|
|Bulk write 10,000 products to IndexedDB|196.2|167.8|
|100 sequential IndexedDB barcode queries|15.6|35.3|
|100 exact in-memory scans including aliases|56.8|55.2|
|Inject validated data to visible dashboard receipt|134.5|142.3|
|Navigate to paginated products|866.2|883.7|
|Filter to last SKU|167.2|165.6|
|Navigate to 50,000-sale table|866.9|867.2|
|Sales page 2|99.5|100.1|
|Filter to last sale|232.7|249.0|
|Open inventory|Unmeasured|833.3|
|Open movements|Unmeasured|133.8|
|Navigate to POS|850.6|849.8|
|Search last POS item|116.0|117.0|
|Submit barcode to cart item|99.9|100.0|
|Increment quantity to visible new total|100.0|133.3|
|JS heap at end, MiB|118|127|

The second run added inventory and movement navigation. Heap uses Chrome DevTools Runtime.getHeapUsage once per session without forced collection. It is neither a peak nor evidence of a leak. Browser interaction measurements include Playwright actionability and two animation frames after matching the expected UI. In-page queries use performance.now. The seed login and initial shell precede injection into the active query cache. Remote transport, large cold hydration, production server latency, whole-workspace writes and slow mobile CPUs are unmeasured. Two development samples cannot establish percentiles, capacity or release targets.

## Optimization and build impact

- A separate Node microbenchmark summed 1,000 lookups in 40,000 balances. Repeated array filtering took 321.33 ms. Building a map and looking up the same IDs took 4.34 ms. Both summed to 20,000 units. The [catalog tests](../../tests/catalog.test.ts) compare scoped counts and partner totals to legacy computations.
- Products and POS now aggregate by site and product once per balance set. POS initially renders 48 tiles and exposes more on request. Exact scanning still covers the full active catalog. The existing barcode index remains usable for primary codes. Aliases require a scan and ambiguity check.
- Sales uses payment, customer and reversal lookups. Dashboard avoids repeated date formatting and payment scans. Partner and report calculations aggregate by ID. Movement annotation uses a product map. Reuse date values on existing rows. Retain route lazy loading and table pagination.
- The final production build precaches 44 entries, 1,446.40 KiB, compared with 41 entries and 1,426.97 KiB at baseline. The 30 JavaScript files in `dist/assets` total 1,386,673 bytes, 441,478 bytes compressed individually with Node gzip. These are build totals, not first-navigation traffic.
- A copy containing the build inputs without the full documentation originally emitted 153 fewer CSS bytes. Inspection showed Tailwind utilities collected from text outside the app. Limiting automatic source detection to `src/` made the final workspace and isolated clean-install artifacts byte-identical. The timings above are development samples taken before the final CSS source restriction and aggregate guard.
- Remaining pressure comes from the whole snapshot, full-row filtering and export, history joins and charts. Measure paged server queries, cache invalidation and actual low-cost till hardware before deciding on virtualization or additional dependencies.

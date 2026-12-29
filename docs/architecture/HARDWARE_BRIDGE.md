# Local hardware bridge proposal

The existing [bridge client](../../frontend/src/hardware/bridgeClient.ts) exposes simulator settings and a display URL. It opens no device connection. [Print preview](../../frontend/src/hardware/printer.ts) invokes browser printing. Keyboard-wedge input reaches the [POS scanner](../../frontend/src/features/pos/scanner.ts) as text. The [settings tests](../../frontend/src/features/settings/Hardware.tsx) are simulations.

## Proposed boundary

A future `hardware-bridge/` package would run on the managed terminal. Keep printer drivers, USB and serial permissions, OS queues, vendor SDKs and device credentials there. The browser would request a small set of named device actions. The Django service would authorize operators, terminal assignments and business actions. A device response alone must never settle a payment or issue an invoice.

1. Pair a terminal with an installation and an allowlisted application origin. Validate an authenticated, encrypted local transport on supported browsers before selecting a protocol. Keep the listener local, restrict privileges and reject arbitrary paths, executable commands and unregistered devices.
2. Discover available devices and capabilities. Include the terminal, stable request ID, device, operation, expiry and minimum payload in each request. Require authorization for sensitive commands. Keep credentials out of Vite.
3. Distinguish unavailable, rejected, queued, completed, failed and unknown outcomes. Deduplicate requests. Require explicit operator reconciliation after ambiguous physical effects. Log outcome metadata without raw private payloads.

|Device|Proposed operation|Acceptance and failure behavior|
|---|---|---|
|Thermal printer|Print a 58 or 80 mm receipt from the saved issuance snapshot.|Verify width, tax lines and cut. Distinguish spool acceptance from paper output. Mark explicit reprints.|
|A4/A5 printer|Print a document with the selected paper size and margins.|Keep browser preview available. Check pagination and physical output before enabling unattended printing.|
|Barcode scanner|Retain keyboard wedge support. Normalize supported USB or serial scanner events when needed.|Preserve leading zeros and suffix configuration. Reuse exact matching, surface ambiguous results and avoid double input.|
|Cash drawer|Request one pulse tied to an authorized drawer action and open shift.|Check terminal and cashier scope. Never auto-repeat a pulse after a timeout. Keep physical opening separate from the cash ledger.|
|Biometric device|Receive mapped attendance events with device event ID, time and employee code.|Verify mapping, clock offset, duplicates and offline order. Keep biometric templates and raw images out of the app.|
|Weighing scale|Read stable weight, unit, precision and tare state.|Reject unstable, stale or unsupported readings. Do not silently convert fractional weights into the current integer-quantity checkout model.|

No device service or physical integration is present. Protocol choice, device models, offline permissions, driver packaging, privacy review and hardware acceptance remain open.

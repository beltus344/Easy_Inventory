# Issued documents

The UUID is the transaction identity. Newly issued display numbers start with PROVISIONAL and are unsuitable for production GST numbering. The sale row stores the reference, date, timestamp, location, tax mode, totals and line JSON including item name, variant, SKU, HSN, quantity, unit price, discount, rate, tax and amount. Its version 1 snapshot stores INR, the trading and available legal names, site and seller details, customer invoice fields, payment facts at issue, footer, logo and paper choices. Missing optional information stays blank.

Checkout serializes these fields before persistence. Both the local record and the mock service retain them. The mock rejects changes or deletion of posted documents. Corrections use linked reversals. Reprints show the balance at issue. Later payments change the live ledger separately. Refunds use the original lines and the issuing context at refund time.

Legacy rows lack this envelope. Preview marks them explicitly, uses saved line information and identifies currently linked payments. Missing seller, customer, SKU, tax or print configuration cannot be recovered from a current master record. No historical identities are backfilled. The database upgrade preserves those rows unchanged. Authoritative numbering, retention and tamper protection require a server.

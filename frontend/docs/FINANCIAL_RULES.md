# Cash and financial rules

The [Phase 12 transaction and approval register](../../docs/backend-handoff/TRANSACTION_RULES.md) covers percentage precision, line discounts, partial receipt invoices, supplier credits, grams, packs and proposed posting boundaries.

All figures are simulated INR in integer paise. Each payment carries a unique ID, operator, local terminal, selling location, currency and applicable open shift. The drawer projection starts with opening cash and adds signed Cash rows once per ID. Supplier payments reduce it. Refunds reverse the corresponding direction. Card, bank and UPI add nothing. Split payments contribute only their cash portion. Later collection belongs to the collecting operator’s open shift at the document site. With no such shift, existing billing remains explicitly outside the drawer. An old unassigned payment cannot be attributed retrospectively.

Deposits and positive adjustments add to the drawer. Withdrawals and negative adjustments reduce it. Manual drawer events require a reason, an open shift and sufficient cash. They express physical custody only. No implicit revenue, expense or balancing bank entry is invented. General accounting entries do not automatically move a drawer. Record any physical movement explicitly once. Closing saves counted cash, expected cash, variance (counted minus expected) and shortage, excess or balanced outcome. The Cashiers report uses this same calculation for open shifts.

The existing demo is single currency and has one logical terminal per browser profile. Legacy rows lack terminal metadata. Only matching legacy shifts and legacy payments are paired. The server must ultimately validate the movement, actor, terminal, posting period and uniqueness. No provider verification is represented.

## Documents, returns, tax and finance

Receipts and GST invoices use the selected tax mode and region. A normal invoice uses zero GST. Percentage discounts add and must stay in the 0–100 range. Round per line to integer paise. Local GST splits by truncating half toward zero for CGST and assigning the remainder to SGST. Interstate GST is IGST. Negative returns offset output tax. Net simulation subtracts received purchase tax including reversals. Reports need both purchasing and billing access to show complete net amounts. Newly seeded purchase amounts include their listed tax. Existing installations keep pre-existing fixture amounts and may require reconciliation.

Full returns reverse recorded tenders once and restore original quantities. Reversed documents and their offsets cannot be collected again. Partial allocation, provider reversals, GST filing, authoritative pricing and statutory reporting require domain and server decisions. Trial totals and estimated profit are illustrative, without validated opening balances, bank reconciliation or period locking.

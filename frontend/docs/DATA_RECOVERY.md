# Terminal recovery

## Connected offline cash

Use **Point of sale → Offline register → Check storage** before disconnection. Request persistence where supported. Quota failures abort the local sale. Check the journal before attempting another payment. Keep the same origin and browser profile. Do not clear browser data, reinstall or reset a terminal to fix a conflict.

- Use **Export recovery file** while the original journal is available. Protect the unencrypted file as confidential. It contains frozen signed transaction evidence, identities and cash details. It excludes passwords, keys, session cookies and pairing codes.
- After restart reconnect as the original operator. Use **Check and synchronize** for the same shift. Verify a lost acknowledgment against the original UUID and server receipt. Do not ring the sale again. Complete any remaining drawer acknowledgment in the existing checkout review.
- For missing entries choose **Restore signed journal** on the enrolled profile while online. Only the complete original export matching the surviving grant counter, signing key, owner, accepted prefix and shift is eligible. The limit is 100 entries and 25 MB. Matching entries are skipped. A restored entry starts uncertain and requires outcome lookup. A restore alone posts no payment.
- Preserve rejected and conflicting evidence. Have a different authorized reviewer record findings under **Sales → Shifts → Offline control**. Do not release stock or close a drawer with unresolved evidence. Loss of the whole profile, a missing key or a mismatched manifest requires escalation. This pilot has no emergency bypass.

See [the operating steps](../../backend/README.md#offline-cash-pilot) before sealing a grant. The following instructions apply only to development mock data.

## Development mock recovery

In Synchronization or Settings → Backup, check used storage and request persistent storage on supported browsers. Treat unavailable, denied and best-effort storage as vulnerable to eviction. No browser profile is a permanent backup.

Use **Export my pending sales** before maintenance, on the originating profile. Version 1 is a strict JSON envelope for a single operator, installation and terminal. It includes original UUIDs, lines, customer billing fields required for frozen documents, tender amounts and methods, issue snapshots, ownership, timestamps, retry counts and prior status. It excludes device credentials, password data, raw error bodies, role settings and unrelated people. Files contain confidential business information and are not encrypted by this app. Restrict access and use managed storage.

Sign back in as the owner on the same terminal. Select the file, validate and confirm import. The file limit is 25 MB and 5,000 entries. Local business logos must be PNG, WebP or JPEG data URLs. The validator checks tender metadata, line calculations on frozen documents and totals. Matching entries already in the queue, acknowledged locally or present in the workspace are skipped. Mismatched IDs, invalid types, inconsistent amounts, unknown sites and foreign owners are rejected. Import updates the queue, local history, sequence and projected stock atomically. Recovered rows require manual review. Check stock, shift, amounts and prior receipt history, then use **Retry transaction** on an individual item. Bulk retry skips conflicts and review entries. The original UUID is reused. Never clear browser data to work around a conflict. Ask a supervisor to release an expired lease if necessary.

The separate administrator workspace export is a diagnostic snapshot, not an import format. It excludes session credentials. Only the queue recovery file restores pending work. Arbitrary cross-terminal restoration, missing identities, overwritten browser profiles, legacy incomplete records and complete server restore require operator verification and a future authoritative service. A local file does not prove that a payment was made or that an invoice was never posted.

Logout clears query memory and disposable catalogs. Customer lists and employee profiles are unnecessary in the terminal cache. Stock balances, owner-specific carts, local sale/tender records, sync data, site counters and the terminal ID remain. The development mock workspace is deliberately persistent and separate. Use a managed browser profile and protect local access. Browser-side checks do not secure records against a person with access to the profile.

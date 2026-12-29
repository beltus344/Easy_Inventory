import { useState } from 'react'
import { Printer } from 'lucide-react'
import { useData } from '@/hooks/useData'
import { readSnapshot } from './snapshot'
import { type Row } from '@/types/domain'
import { money, dateLabel } from '@/utils/format'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { printDocument } from '@/hardware/printer'
import { type Line, splitTax } from '../taxation/calculation'
import './print.css'
export function Preview({
  sale: r,
  close,
  thermal = false,
  payments,
}: {
  sale: Row
  close: () => void
  thermal?: boolean
  payments?: Row[]
}) {
  const d = useData(),
    snapshot = readSnapshot(r),
    business = snapshot?.business,
    customer = snapshot?.customer
  const [size, set] = useState<string>(thermal ? business?.thermal || '80mm' : business?.paper || 'A4')
  const lines: Line[] = JSON.parse(r.lines),
    list = snapshot?.payments ?? payments ?? d.payments.filter((p) => p.document === r.id)
  const [dispatch, toggle] = useState(false)
  const small = size.includes('mm'),
    sign = Number(r.amount) < 0 ? -1 : 1
  return (
    <Dialog wide title="Print preview" onClose={close}>
      <div className="row between wrap no-print mb-5">
        {snapshot && ['Normal invoice', 'GST invoice'].includes(r.kind) && (
          <Button variant="outline" onClick={() => toggle(!dispatch)}>
            {dispatch ? 'Show invoice' : 'Delivery challan preview'}
          </Button>
        )}
        <select aria-label="Paper size" value={size} onChange={(e) => set(e.target.value)}>
          {['58mm', '80mm', 'A4', 'A5'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <Button onClick={() => printDocument(size)}>
          <Printer />
          Print
        </Button>
      </div>
      <article
        className={'invoice ' + (small ? 'receipt' : '')}
        style={{ width: small ? size : size === 'A5' ? '148mm' : '210mm' }}
      >
        {business?.image && <img src={business.image} alt="Business logo" width="52" />}
        {!snapshot && (
          <p role="alert">
            Legacy document · Original identity and print settings unavailable. Payments reflect the
            current ledger.
          </p>
        )}
        <h2>{business?.name || 'Seller unavailable'}</h2>
        {business?.legalName && <div>{business.legalName}</div>}
        <div>
          {business?.address} · {snapshot?.site.name || r.location} {snapshot?.site.address}
        </div>
        {business?.gstin && <div>GSTIN {business.gstin}</div>}
        <h3>
          {dispatch ? 'Delivery challan · Draft' : r.kind} · {r.name}
        </h3>
        <div>
          {dateLabel(r.date)} ·{' '}
          {customer?.name || (r.customer ? 'Customer unavailable' : 'Walk-in customer')}{' '}
          {customer?.gstin} {customer?.address}
        </div>
        {dispatch ? (
          <>
            <p>Simulated dispatch copy · No goods movement or statutory document issued.</p>
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>SKU</th>
                  <th>Quantity</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.product}>
                    <td>{l.name}</td>
                    <td>{l.sku}</td>
                    <td>
                      {l.qty} {l.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Received by ____________________</p>
          </>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  {!small && (
                    <>
                      <th>Rate</th>
                      <th>GST</th>
                    </>
                  )}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.product}>
                    <td>
                      {l.name} {l.sku}
                      <br />
                      {l.hsn && 'HSN ' + l.hsn + ' · '}
                      {l.gst}%{!!l.discount && <small> · Discount {money(l.discount)}</small>}
                    </td>
                    <td>
                      {l.qty} {l.unit}
                    </td>
                    {!small && (
                      <>
                        <td>{money(l.price)}</td>
                        <td>{money(sign * l.tax)}</td>
                      </>
                    )}
                    <td>{money(sign * l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!!Number(r.discount) && <div>Discount applied · {money(+r.discount)}</div>}
            <div>Taxable value · {money(+r.amount - Number(r.tax))}</div>
            {Object.entries(splitTax(+r.tax, r.region)).map(([k, n]) => (
              <div key={k}>
                {k} · {money(n)}
              </div>
            ))}
            <h3>Total {money(+r.amount)}</h3>
            {list.map((p) => (
              <div key={p.id}>
                {p.method} · {money(+p.amount)}
              </div>
            ))}
            {!['Quotation', 'Proforma invoice'].includes(r.kind) && (
              <b>
                {snapshot ? 'Balance at issue' : 'Balance'}{' '}
                {money(+r.amount - list.reduce((sum, p) => sum + Number(p.amount), 0))}
              </b>
            )}
            <div>Simulated billing · No payment verified</div>
          </>
        )}
        <div>{business?.footer}</div>
      </article>
    </Dialog>
  )
}

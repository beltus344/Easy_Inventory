import { useState } from 'react'
import { Table } from '@/components/tables/Table'
import { useData } from '@/hooks/useData'
export function AuditLog() {
  const { audit } = useData()
  const [actor, filter] = useState('')
  return (
    <div className="stack">
      <p>
        Local mock history · Successful changes only. Server retention and tamper protection unavailable.
      </p>
      <label>
        Filter by operator
        <select value={actor} onChange={(e) => filter(e.target.value)}>
          <option value="">All operators</option>
          {[...new Set(audit.map((r) => r.actor))].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      {!audit.length ? (
        <p>No changes recorded in this workspace.</p>
      ) : (
        <Table
          key={actor}
          title="Audit log"
          rows={audit.filter((r) => !actor || r.actor === actor)}
          cols={[
            ['at', 'Time (UTC)'],
            ['actor', 'Operator'],
            ['actorId', 'ID'],
            ['revision', 'Revision'],
            ['name', 'Action'],
            ['details', 'Affected records'],
          ]}
        />
      )}
    </div>
  )
}

import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useData, useSave } from '@/hooks/useData'
import { can, type Permission } from '@/constants/access'
import { useUser } from '@/stores/session'
import { type Resource, type Row, change, owners } from '@/types/domain'
import { money } from '@/utils/format'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'
import { Table, type Col } from '../tables/Table'
import { Editor, type Field } from '../forms/Editor'
import { Title } from './Common'
export function Details({ fields, row }: { fields: Field[]; row: Row }) {
  return (
    <dl className="details">
      {fields
        .filter((f) => row[f.key])
        .map((f) => {
          const value = row[f.key],
            option = f.options?.find((x) => typeof x !== 'string' && x.id === value)
          return (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>
                {f.type === 'image' ? (
                  <img width="80" alt={f.label} src={value} />
                ) : f.type === 'money' ? (
                  money(+value)
                ) : typeof option === 'object' ? (
                  option.name
                ) : (
                  value
                )}
              </dd>
            </div>
          )
        })}
    </dl>
  )
}
type Props = {
  title: string
  singular: string
  resource: Resource
  fields: Field[]
  cols: Col[]
  rows?: Row[]
  revealSaved?: boolean
  details?: (r: Row) => ReactNode
  actions?: (r: Row) => ReactNode
  top?: ReactNode
  editValues?: (r: Row) => Row
  prepare?: (r: Row) => Row
  extra?: ReactNode
}
export function Directory({
  title,
  singular,
  resource,
  fields,
  cols,
  rows,
  revealSaved,
  actions,
  details,
  editValues,
  prepare,
  extra,
  top,
}: Props) {
  const d = useData(),
    save = useSave(),
    user = useUser(),
    [params, setParams] = useSearchParams()
  const [edit, set] = useState<Row | null | undefined>(),
    [lastSave, reveal] = useState<{ id: string; revision: number }>(),
    [id, view] = useState('')
  const selected = d[resource].find((r) => r.id === id)
  const write = can(user, ('write:' + owners[resource]) as Permission)
  return (
    <div className="stack">
      <Title name={title}>
        {write && (
          <>
            {extra}
            <Button onClick={() => set(null)}>
              <Plus />
              Add {singular}
            </Button>
          </>
        )}
      </Title>
      {top}
      <Table
        key={resource + ':' + (params.get('q') || '')}
        initial={params.get('q') || ''}
        title={title}
        rows={rows ?? d[resource]}
        reveal={lastSave && d.revision > lastSave.revision ? lastSave : undefined}
        cols={cols}
        actions={(r) => (
          <>
            <Button size="sm" variant="outline" onClick={() => view(r.id)}>
              Details
            </Button>
            {write && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => set(d[resource].find((x) => x.id === r.id))}
                >
                  Edit
                </Button>
                {actions?.(r)}
              </>
            )}
          </>
        )}
      />
      {edit !== undefined && (
        <Editor
          title={(edit ? 'Edit ' : 'Add ') + singular}
          fields={fields}
          initial={edit && editValues ? editValues(edit) : (edit ?? undefined)}
          onClose={() => set(undefined)}
          submit={async (r) => {
            if (edit) {
              const current = d[resource].find((x) => x.id === edit.id)
              if (
                !current ||
                Object.keys(current).length !== Object.keys(edit).length ||
                Object.keys(edit).some((k) => edit[k] !== current[k])
              )
                throw Error(
                  'This record changed while you were editing. Reopen it to review the latest values.',
                )
            }
            const next = prepare ? prepare(r) : r
            const saved = await save(title + ' updated', change(resource, next))
            if (saved && revealSaved) reveal({ id: next.id, revision: d.revision })
            if (
              saved &&
              resource === 'products' &&
              edit &&
              params.get('q') === edit.sku &&
              next.sku !== edit.sku
            ) {
              const query = new URLSearchParams(params)
              query.set('q', next.sku)
              setParams(query, { replace: true })
            }
            return saved
          }}
        />
      )}
      {selected && (
        <Dialog title={selected.name} wide onClose={() => view('')}>
          <div className="stack">
            <Details fields={fields} row={selected} />
            {details?.(selected)}
          </div>
        </Dialog>
      )}
    </div>
  )
}

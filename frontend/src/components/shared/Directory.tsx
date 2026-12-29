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
  details?: (r: Row) => ReactNode
  actions?: (r: Row) => ReactNode
  top?: ReactNode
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
  actions,
  details,
  prepare,
  extra,
  top,
}: Props) {
  const d = useData(),
    save = useSave(),
    user = useUser(),
    [params] = useSearchParams()
  const [edit, set] = useState<Row | null | undefined>(),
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
        key={params.get('q')}
        initial={params.get('q') || ''}
        title={title}
        rows={rows ?? d[resource]}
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
          initial={edit ?? undefined}
          onClose={() => set(undefined)}
          submit={(r) => save(title + ' updated', change(resource, prepare ? prepare(r) : r))}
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

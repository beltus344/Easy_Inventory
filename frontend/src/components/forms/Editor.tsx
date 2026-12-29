import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Dialog } from '../ui/dialog'
import { Button } from '../ui/button'
import { message } from '@/api/interceptors'
import { paise } from '@/utils/format'
import { type Row, record } from '@/types/domain'
export type Field = {
  key: string
  label: string
  type?: 'money' | 'email' | 'date' | 'time' | 'number' | 'image' | 'tel' | 'url' | 'gstin'
  options?: string[] | Row[]
  optional?: boolean
  initial?: string
  min?: number
  max?: number
  step?: number
  pattern?: string
}
export const field = (key: string, label: string, type?: Field['type'], optional = false): Field => ({
  key,
  label,
  type,
  optional,
})
export const pick = (
  key: string,
  label: string,
  options: string[] | Row[],
  optional = false,
): Field => ({ key, label, options, optional })
export const nameField = field('name', 'Name')
type Props = {
  title: string
  fields: Field[]
  initial?: Row
  onClose: () => void
  submit: (r: Row) => Promise<boolean>
  embedded?: boolean
}
export function Editor({ title, fields, initial, onClose, submit, embedded }: Props) {
  const defaults = Object.fromEntries(
    fields.map((f) => [
      f.key,
      initial?.[f.key]
        ? f.type === 'money'
          ? String(Number(initial[f.key]) / 100)
          : initial[f.key]
        : (f.initial ?? ''),
    ]),
  )
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { isSubmitting },
  } = useForm<Record<string, string>>({ defaultValues: defaults })
  const [error, set] = useState('')
  const form = (
    <form
      className="stack"
      onSubmit={handleSubmit(async (values) => {
        try {
          const data: Record<string, string> = {}
          for (const f of fields) {
            const v = String(values[f.key] ?? '').trim()
            if (!v && !f.optional) throw Error(f.label + ' is required.')
            data[f.key] = v && f.type === 'money' ? String(paise(v)) : v
          }
          if (await submit(record({ ...initial, ...data }))) onClose()
        } catch (e) {
          set(message(e))
          toast.error(message(e))
        }
      })}
    >
      <div className="fields">
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            {f.optional ? ' (optional)' : ''}
            {f.options ? (
              <select required={!f.optional} {...register(f.key)}>
                <option value="">Select…</option>
                {f.options.map((opt) =>
                  typeof opt === 'string' ? (
                    <option key={opt}>{opt}</option>
                  ) : (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ),
                )}
              </select>
            ) : f.type === 'image' ? (
              <>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    if (
                      file.size > 500000 ||
                      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
                    ) {
                      e.target.value = ''
                      toast.error('Use a PNG, WebP or JPEG up to 500 KB.')
                      return
                    }
                    const reader = new FileReader()
                    reader.onload = () => setValue(f.key, String(reader.result))
                    reader.onerror = () => toast.error('Image could not be read.')
                    reader.readAsDataURL(file)
                  }}
                />
                {watch(f.key) && (
                  <button type="button" className="link" onClick={() => setValue(f.key, '')}>
                    Remove image
                  </button>
                )}
              </>
            ) : (
              <input
                required={!f.optional}
                type={f.type === 'money' ? 'number' : f.type === 'gstin' ? 'text' : (f.type ?? 'text')}
                min={f.min ?? 0}
                max={f.max ?? (f.type === 'number' ? 1000000 : undefined)}
                step={f.step ?? (f.type === 'money' ? 0.01 : 1)}
                pattern={
                  f.pattern ??
                  (f.type === 'tel'
                    ? '[+]?[0-9]{10,13}'
                    : f.type === 'gstin'
                      ? '[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]'
                      : undefined)
                }
                {...register(f.key)}
              />
            )}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row justify-end">
        {!embedded && (
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        )}
        <Button disabled={isSubmitting}>{isSubmitting ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  )
  return embedded ? (
    form
  ) : (
    <Dialog wide={fields.length > 5} title={title} onClose={onClose}>
      {form}
    </Dialog>
  )
}

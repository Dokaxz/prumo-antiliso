import { useEffect, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { Button } from './Button'
import { Dialog } from './Dialog'
import { Field, Input } from './Field'

interface ConfirmRequest {
  kind: 'confirm' | 'prompt'
  title: string
  message?: ReactNode
  details?: string[]
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  inputLabel?: string
  defaultValue?: string
  resolve: (v: boolean | string | null) => void
}

const useConfirmStore = create<{ req: ConfirmRequest | null; set: (r: ConfirmRequest | null) => void }>()((set) => ({
  req: null,
  set: (r) => set({ req: r }),
}))

export function confirm(opts: Omit<ConfirmRequest, 'kind' | 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirmStore.getState().set({ ...opts, kind: 'confirm', resolve: (v) => resolve(v === true) })
  })
}

export function prompt(opts: Omit<ConfirmRequest, 'kind' | 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => {
    useConfirmStore.getState().set({ ...opts, kind: 'prompt', resolve: (v) => resolve(typeof v === 'string' ? v : null) })
  })
}

export function ConfirmHost() {
  const req = useConfirmStore((s) => s.req)
  const set = useConfirmStore((s) => s.set)
  const [value, setValue] = useState('')
  useEffect(() => setValue(req?.defaultValue ?? ''), [req])
  if (!req) return null
  const close = (v: boolean | string | null) => {
    req.resolve(v)
    set(null)
  }
  const submit = () => {
    if (req.kind === 'prompt') {
      if (value.trim()) close(value.trim())
    } else close(true)
  }
  return (
    <Dialog
      open
      variant="modal"
      size="sm"
      title={req.title}
      onClose={() => close(req.kind === 'prompt' ? null : false)}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(req.kind === 'prompt' ? null : false)}>
            Cancelar
          </Button>
          <Button variant={req.tone === 'danger' ? 'danger' : 'primary'} onClick={submit} autoFocus={req.kind === 'confirm'}>
            {req.confirmLabel ?? 'Confirmar'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="space-y-3"
      >
        {req.message && <div className="text-sm leading-relaxed text-fg-2">{req.message}</div>}
        {req.details && req.details.length > 0 && (
          <ul className="space-y-1 rounded-ctl border border-line bg-surface-2 px-3 py-2.5 text-[13px] text-fg-2">
            {req.details.map((d) => (
              <li key={d} className="flex gap-2">
                <span aria-hidden className="text-fg-3">
                  •
                </span>
                {d}
              </li>
            ))}
          </ul>
        )}
        {req.kind === 'prompt' && (
          <Field label={req.inputLabel ?? 'Nome'}>
            <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} />
          </Field>
        )}
      </form>
    </Dialog>
  )
}

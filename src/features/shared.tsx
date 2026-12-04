import { FileText, Image as ImageIcon, Paperclip, Plus, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { Button } from '@/components/ui/Button'
import { confirm, prompt } from '@/components/ui/Confirm'
import { controlClass, Input, Select, useFieldId, type Option } from '@/components/ui/Field'
import { toast } from '@/components/ui/Toast'
import { openAttachment, save, storeAttachment, undo } from '@/data/actions'
import { getData, type Patch } from '@/data/store'
import { CARD_STATUS_LABEL } from '@/domain/labels'
import type { Attachment, CategoryKind } from '@/domain/model'
import { useData } from '@/hooks/useFinance'
import { formatMoney } from '@/lib/money'
import { cn, normalize, nowStamp, uid } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Feedback padrão
// ---------------------------------------------------------------------------

export function savedToast(message: string, inverse?: Patch, description?: string) {
  toast.success(message, {
    description,
    action: inverse ? { label: 'Desfazer', onClick: () => undo(inverse) } : undefined,
  })
}

export async function confirmAndDelete(opts: {
  title: string
  message?: string
  details?: string[]
  run: () => Patch
  done: string
}): Promise<boolean> {
  const ok = await confirm({
    title: opts.title,
    message: opts.message ?? 'Você pode desfazer logo após excluir.',
    details: opts.details,
    confirmLabel: 'Excluir',
    tone: 'danger',
  })
  if (!ok) return false
  const inverse = opts.run()
  savedToast(opts.done, inverse)
  return true
}

/** Valida com o schema do modelo e devolve mensagens por campo. */
export function validate<T>(schema: z.ZodType<T>, value: unknown): { ok: true; data: T } | { ok: false; errors: Record<string, string> } {
  const r = schema.safeParse(value)
  if (r.success) return { ok: true, data: r.data }
  const errors: Record<string, string> = {}
  for (const issue of r.error.issues) {
    const key = String(issue.path[0] ?? '_')
    if (!errors[key]) errors[key] = issue.message
  }
  return { ok: false, errors }
}

// ---------------------------------------------------------------------------
// Seletores
// ---------------------------------------------------------------------------

export function CategorySelect({ kind, value, onChange }: { kind: CategoryKind; value: string; onChange: (id: string) => void }) {
  const data = useData()
  const cats = data.categories.filter((c) => c.kind === kind && (!c.archived || c.id === value))
  const NEW = '__new__'
  return (
    <Select
      value={value}
      placeholder="Escolha uma categoria"
      onChange={async (e) => {
        if (e.target.value !== NEW) return onChange(e.target.value)
        const name = await prompt({ title: 'Nova categoria', inputLabel: 'Nome da categoria', confirmLabel: 'Criar' })
        if (!name) return
        const exists = getData().categories.find((c) => c.kind === kind && normalize(c.name) === normalize(name))
        if (exists) return onChange(exists.id)
        const cat = { id: uid(), name, kind, color: '#8b93a1', icon: 'circle-dashed', archived: false, createdAt: nowStamp() }
        save('categories', cat)
        onChange(cat.id)
        toast.success(`Categoria “${name}” criada`, { description: 'Personalize cor e ícone em Configurações › Categorias.' })
      }}
      options={[...cats.map((c) => ({ value: c.id, label: c.name })), { value: NEW, label: '+ Nova categoria…' }]}
    />
  )
}

export function AccountSelect({ value, onChange, exclude, placeholder = 'Escolha uma conta', allowNone }: { value: string; onChange: (id: string) => void; exclude?: string; placeholder?: string; allowNone?: string }) {
  const data = useData()
  const opts: Option[] = data.accounts
    .filter((a) => (!a.archived || a.id === value) && a.id !== exclude)
    .map((a) => ({ value: a.id, label: a.institution ? `${a.name} · ${a.institution}` : a.name }))
  if (allowNone) opts.unshift({ value: '', label: allowNone })
  return <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={allowNone ? undefined : placeholder} options={opts} />
}

export function CardSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const data = useData()
  const opts = data.cards
    .filter((c) => c.status === 'active' || c.id === value)
    .map((c) => ({ value: c.id, label: `${c.nickname || c.name}${c.last4 ? ` •••• ${c.last4}` : ''}${c.status !== 'active' ? ` (${CARD_STATUS_LABEL[c.status]})` : ''}` }))
  return <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder="Escolha um cartão" options={opts} />
}

export function DayInput({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <Select
      value={String(value)}
      onChange={(e) => onChange(Number(e.target.value))}
      options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `Dia ${i + 1}` }))}
    />
  )
}

export function DateInput({ value, onChange, min, max }: { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  return <Input type="date" value={value} min={min} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} required />
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

export function TagsInput({ value, onChange, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[] }) {
  const f = useFieldId()
  const [text, setText] = useState('')
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, '').toLowerCase()
    if (!t || value.includes(t) || value.length >= 12) return
    onChange([...value, t.slice(0, 30)])
  }
  const listId = `${f.id}-tags`
  return (
    <div className={cn(controlClass, 'flex min-h-10 flex-wrap items-center gap-1.5 border-line py-1.5 focus-within:border-primary')}>
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-full bg-surface-3 py-0.5 pl-2 pr-1 text-xs font-medium text-fg-2">
          #{t}
          <button type="button" aria-label={`Remover tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))} className="rounded-full p-0.5 hover:bg-line-strong">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={f.id}
        list={listId}
        value={text}
        onChange={(e) => {
          const v = e.target.value
          if (v.endsWith(',') || v.endsWith(' ')) {
            add(v.slice(0, -1))
            setText('')
          } else setText(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(text)
            setText('')
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
        }}
        onBlur={() => {
          if (text) {
            add(text)
            setText('')
          }
        }}
        placeholder={value.length ? '' : 'viagem, trabalho…'}
        className="h-7 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-3"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).slice(0, 20).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  )
}

export function allTags(): string[] {
  const d = getData()
  const set = new Set<string>()
  for (const t of d.transactions) t.tags.forEach((x) => set.add(x))
  for (const t of d.cardEntries) t.tags.forEach((x) => set.add(x))
  return [...set].sort()
}

// ---------------------------------------------------------------------------
// Anexos
// ---------------------------------------------------------------------------

export function AttachmentsField({ value, onChange }: { value: Attachment[]; onChange: (v: Attachment[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="space-y-1.5">
          {value.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-ctl border border-line bg-surface-2 px-2.5 py-2">
              {a.type.startsWith('image/') ? <ImageIcon className="size-4 text-fg-3" aria-hidden /> : <FileText className="size-4 text-fg-3" aria-hidden />}
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-[13px] text-fg hover:underline"
                onClick={() => openAttachment(a).catch((e: Error) => toast.error(e.message))}
              >
                {a.name}
              </button>
              <span className="text-[11.5px] text-fg-3">{Math.max(1, Math.round(a.size / 1024))} KB</span>
              <button type="button" aria-label={`Remover ${a.name}`} onClick={() => onChange(value.filter((x) => x.id !== a.id))} className="rounded p-0.5 text-fg-3 hover:text-fg">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (!files.length) return
          setBusy(true)
          const added: Attachment[] = []
          for (const f of files.slice(0, 5 - value.length)) {
            try {
              added.push(await storeAttachment(f))
            } catch (err) {
              toast.error(err instanceof Error ? err.message : 'Não foi possível anexar')
            }
          }
          setBusy(false)
          if (added.length) onChange([...value, ...added])
        }}
      />
      {value.length < 5 && (
        <Button size="sm" variant="secondary" loading={busy} icon={<Paperclip className="size-4" />} onClick={() => input.current?.click()}>
          Anexar comprovante
        </Button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Diversos
// ---------------------------------------------------------------------------

export function Hint({ children, tone = 'neutral', icon }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'primary'; icon?: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-start gap-2 rounded-ctl px-3 py-2.5 text-[12.5px] leading-relaxed [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0',
        tone === 'warn' && 'bg-[color-mix(in_oklab,var(--warn)_12%,transparent)] text-fg-2 [&>svg]:text-warn-ink',
        tone === 'primary' && 'bg-primary-soft text-fg-2 [&>svg]:text-primary-ink',
        tone === 'neutral' && 'bg-surface-2 text-fg-2 [&>svg]:text-fg-3',
      )}
    >
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-6 flex items-center justify-between gap-2 first:mt-0">
      <h3 className="text-[13px] font-semibold text-fg">{children}</h3>
      {action}
    </div>
  )
}

export function AddButton({ children, onClick, variant = 'primary' }: { children: ReactNode; onClick: () => void; variant?: 'primary' | 'secondary' | 'soft' }) {
  return (
    <Button variant={variant} size="sm" icon={<Plus className="size-4" />} onClick={onClick}>
      {children}
    </Button>
  )
}

/** Descrições usadas antes (para autocompletar e sugerir categoria). */
export function descriptionMemory(kind: 'income' | 'expense' | 'card') {
  const d = getData()
  const map = new Map<string, string>()
  const put = (desc: string, cat?: string) => {
    if (desc && cat && !map.has(normalize(desc))) map.set(normalize(desc), cat)
  }
  if (kind === 'card') [...d.cardEntries].reverse().forEach((e) => e.type === 'purchase' && put(e.description, e.categoryId))
  else [...d.transactions].reverse().filter((t) => t.type === kind).forEach((t) => put(t.description, t.categoryId))
  const names =
    kind === 'card'
      ? d.cardEntries.map((e) => e.description)
      : d.transactions.filter((t) => t.type === kind).map((t) => t.description)
  return { categoryFor: (desc: string) => map.get(normalize(desc)), names: [...new Set(names)].slice(-200).reverse() }
}

export function moneyHint(cents: number) {
  return formatMoney(cents)
}

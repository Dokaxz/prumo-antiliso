import { Check, ChevronDown } from 'lucide-react'
import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '@/lib/utils'

const FieldCtx = createContext<{ id: string; invalid: boolean; describedBy?: string } | null>(null)

export function useFieldId(): { id: string; invalid: boolean; describedBy?: string } {
  const ctx = useContext(FieldCtx)
  const fallback = useId()
  return ctx ?? { id: fallback, invalid: false }
}

interface FieldProps {
  label?: ReactNode
  hint?: ReactNode
  error?: string | null
  className?: string
  children: ReactNode
  optional?: boolean
  action?: ReactNode
}

/** Rótulo + controle + dica/erro, com ids ligados para leitores de tela. */
export function Field({ label, hint, error, className, children, optional, action }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  return (
    <FieldCtx.Provider value={{ id, invalid: !!error, describedBy: error || hint ? hintId : undefined }}>
      <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
        {(label || action) && (
          <div className="flex items-center justify-between gap-2">
            {label && (
              <label htmlFor={id} className="text-[13px] font-medium text-fg-2">
                {label}
                {optional && <span className="ml-1 font-normal text-fg-3">(opcional)</span>}
              </label>
            )}
            {action}
          </div>
        )}
        {children}
        {error ? (
          <p id={hintId} className="text-xs font-medium text-bad-ink" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-xs text-fg-3">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldCtx.Provider>
  )
}

export const controlClass =
  'w-full rounded-ctl border bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-fg-3 hover:border-line-strong focus:border-primary focus:shadow-[0_0_0_3px_var(--primary-soft)] disabled:cursor-not-allowed disabled:opacity-60'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const f = useFieldId()
  return (
    <input
      id={f.id}
      aria-invalid={f.invalid || undefined}
      aria-describedby={f.describedBy}
      className={cn(controlClass, 'h-10', f.invalid ? 'border-bad' : 'border-line', className)}
      {...rest}
    />
  )
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const f = useFieldId()
  return (
    <textarea
      id={f.id}
      aria-invalid={f.invalid || undefined}
      aria-describedby={f.describedBy}
      className={cn(controlClass, 'min-h-20 py-2.5 leading-relaxed', f.invalid ? 'border-bad' : 'border-line', className)}
      {...rest}
    />
  )
}

export interface Option {
  value: string
  label: string
  group?: string
  disabled?: boolean
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  options: Option[]
  placeholder?: string
}

export function Select({ options, placeholder, className, ...rest }: SelectProps) {
  const f = useFieldId()
  const groups = new Map<string, Option[]>()
  const loose: Option[] = []
  for (const o of options) {
    if (o.group) {
      const arr = groups.get(o.group) ?? []
      arr.push(o)
      groups.set(o.group, arr)
    } else loose.push(o)
  }
  return (
    <div className="relative">
      <select
        id={f.id}
        aria-invalid={f.invalid || undefined}
        aria-describedby={f.describedBy}
        className={cn(controlClass, 'h-10 appearance-none pr-9', f.invalid ? 'border-bad' : 'border-line', className)}
        {...rest}
      >
        {placeholder !== undefined && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {loose.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {[...groups.entries()].map(([g, opts]) => (
          <optgroup key={g} label={g}>
            {opts.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
    </div>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
  description?: ReactNode
  disabled?: boolean
  className?: string
}

export function Switch({ checked, onChange, label, description, disabled, className }: SwitchProps) {
  const id = useId()
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      {(label || description) && (
        <label htmlFor={id} className="min-w-0 cursor-pointer select-none">
          {label && <span className="block text-sm font-medium text-fg">{label}</span>}
          {description && <span className="mt-0.5 block text-xs text-fg-3">{description}</span>}
        </label>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-50',
          checked ? 'border-primary bg-primary' : 'border-line-strong bg-surface-3',
        )}
      >
        <span
          className={cn(
            'inline-block size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.3)] transition-transform duration-200 ease-out-expo',
            checked ? 'translate-x-[18px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </div>
  )
}

interface CheckboxProps {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
  className?: string
}

export function Checkbox({ checked, onChange, label, className }: CheckboxProps) {
  return (
    <label className={cn('inline-flex cursor-pointer select-none items-center gap-2 text-sm text-fg', className)}>
      <span
        className={cn(
          'relative flex size-[18px] items-center justify-center rounded-[5px] border transition-colors',
          checked ? 'border-primary bg-primary text-primary-fg' : 'border-line-strong bg-surface',
        )}
      >
        <input type="checkbox" className="absolute inset-0 cursor-pointer opacity-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {checked && <Check className="size-3" strokeWidth={3} aria-hidden />}
      </span>
      {label}
    </label>
  )
}

/** Grade de campos responsiva. */
export function FormGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', className)}>{children}</div>
}

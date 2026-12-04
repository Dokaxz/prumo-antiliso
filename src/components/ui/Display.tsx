import type { ReactNode } from 'react'
import { useFinance } from '@/data/store'
import { formatMoney, formatMoneyParts, type Cents } from '@/lib/money'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Valores monetários
// ---------------------------------------------------------------------------

function useHidden() {
  return useFinance((s) => s.data.settings.hideValues)
}

interface MoneyProps {
  value: Cents
  className?: string
  /** Número de destaque: centavos menores e mais discretos. */
  display?: boolean
  compact?: boolean
  signed?: boolean
  /** Ignora a preferência "ocultar valores" (ex.: dentro de formulários). */
  alwaysVisible?: boolean
}

export function Money({ value, className, display, compact, signed, alwaysVisible }: MoneyProps) {
  const hidden = useHidden() && !alwaysVisible
  useFinance((s) => s.data.settings.currency)
  if (hidden) {
    return (
      <span className={cn('whitespace-nowrap', className)} aria-label="Valor oculto">
        <span className={display ? 'opacity-70' : ''}>R$</span> <span className="tracking-[0.12em]">••••</span>
      </span>
    )
  }
  if (compact) return <span className={cn('whitespace-nowrap', className)}>{formatMoney(value, { compact: true, signDisplay: signed ? 'exceptZero' : 'auto' })}</span>
  if (!display) return <span className={cn('whitespace-nowrap', className)}>{formatMoney(value, { signDisplay: signed ? 'exceptZero' : 'auto' })}</span>
  const p = formatMoneyParts(value, { signDisplay: signed ? 'exceptZero' : 'auto' })
  return (
    <span className={cn('whitespace-nowrap', className)} aria-label={formatMoney(value)}>
      {p.sign && <span className="mr-0.5">{p.sign}</span>}
      <span className="mr-[0.18em] text-[0.55em] font-medium opacity-60 align-[0.42em]">{p.symbol}</span>
      {p.integer}
      <span className="text-[0.6em] opacity-55">
        {p.decimal}
        {p.fraction}
      </span>
    </span>
  )
}

/** Valor de lista com sinal: entradas em verde (+), saídas neutras (−), neutros sem sinal. */
export function Amount({ value, sign, className, strike }: { value: Cents; sign: 1 | -1 | 0; className?: string; strike?: boolean }) {
  const hidden = useHidden()
  useFinance((s) => s.data.settings.currency)
  const txt = hidden ? 'R$ ••••' : formatMoney(Math.abs(value))
  return (
    <span
      className={cn(
        'tnum whitespace-nowrap font-semibold',
        sign === 1 ? 'text-pos-ink' : sign === -1 ? 'text-fg' : 'text-fg-2',
        strike && 'line-through opacity-60',
        className,
      )}
    >
      {sign === 1 ? '+ ' : sign === -1 ? '− ' : ''}
      {txt}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

export function Panel({ children, className, as: As = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article' }) {
  return <As className={cn('rounded-card border border-line bg-surface shadow-card', className)}>{children}</As>
}

export function PanelHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-4', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">{title}</h2>
        {description && <p className="mt-0.5 text-[12.5px] text-fg-3">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-fg md:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-[13.5px] text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------

type Tone = 'neutral' | 'primary' | 'good' | 'warn' | 'bad' | 'accent'

const BADGE: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-fg-2',
  primary: 'bg-primary-soft text-primary-ink',
  accent: 'bg-accent-soft text-fg',
  good: 'bg-[color-mix(in_oklab,var(--good)_14%,transparent)] text-good-ink',
  warn: 'bg-[color-mix(in_oklab,var(--warn)_16%,transparent)] text-warn-ink',
  bad: 'bg-[color-mix(in_oklab,var(--bad)_14%,transparent)] text-bad-ink',
}

export function Badge({ tone = 'neutral', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium [&>svg]:size-3', BADGE[tone], className)}>
      {icon}
      {children}
    </span>
  )
}

/** Barra de progresso: a cor carrega a severidade; o trilho é um tom claro da mesma rampa. */
export function Meter({
  value,
  tone = 'auto',
  color,
  className,
  size = 'md',
  label,
}: {
  value: number
  tone?: 'auto' | 'primary' | 'accent' | 'good'
  color?: string
  className?: string
  size?: 'sm' | 'md'
  label?: string
}) {
  const v = Math.max(0, Math.min(1, value))
  const mono = useFinance((st) => st.data.settings.monochrome)
  const fill =
    (mono && color && !color.startsWith('var(') ? undefined : color) ??
    (tone === 'auto'
      ? value >= 1
        ? 'var(--bad)'
        : value >= 0.8
          ? 'var(--warn)'
          : 'var(--primary)'
      : tone === 'accent'
        ? 'var(--accent)'
        : tone === 'good'
          ? 'var(--good)'
          : 'var(--primary)')
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn('w-full overflow-hidden rounded-full', size === 'sm' ? 'h-1.5' : 'h-2', className)}
      style={{ background: `color-mix(in oklab, ${fill} 16%, transparent)` }}
    >
      <div className="h-full rounded-full transition-[width] duration-500 ease-out-expo" style={{ width: `${v * 100}%`, background: fill }} />
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {icon && <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-surface-2 text-fg-3 [&>svg]:size-5">{icon}</div>}
      <p className="text-[15px] font-semibold text-fg">{title}</p>
      {description && <p className="mt-1 max-w-[46ch] text-[13px] leading-relaxed text-fg-3">{description}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-ctl', className)} />
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1.5 py-px font-sans text-[11px] text-fg-3">{children}</kbd>
}

/** Linha "rótulo .... valor" para resumos. */
export function StatRow({ label, value, hint, className }: { label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5', className)}>
      <span className="text-[13px] text-fg-3">{label}</span>
      <span className="text-right">
        <span className="tnum text-[13.5px] font-medium text-fg">{value}</span>
        {hint && <span className="block text-[11.5px] text-fg-3">{hint}</span>}
      </span>
    </div>
  )
}

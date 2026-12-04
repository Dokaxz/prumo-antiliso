import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SegmentedProps<T extends string> {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; label: ReactNode; icon?: ReactNode; disabled?: boolean }>
  size?: 'sm' | 'md'
  className?: string
  block?: boolean
  label?: string
}

/** Controle segmentado (escolha única entre poucas opções). */
export function Segmented<T extends string>({ value, onChange, options, size = 'md', className, block, label }: SegmentedProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex rounded-ctl border border-line bg-surface-2 p-0.5', block && 'flex w-full', className)}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(var(--r-ctl)-3px)] font-medium transition-[background-color,color,box-shadow] duration-150 disabled:opacity-40',
              size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-8 px-3 text-[13px]',
              block && 'flex-1',
              active ? 'bg-surface text-fg shadow-[0_1px_2px_rgba(0,0,0,0.12),0_0_0_1px_var(--line)]' : 'text-fg-3 hover:text-fg',
            )}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

interface TabsProps<T extends string> {
  value: T
  onChange: (v: T) => void
  tabs: Array<{ value: T; label: ReactNode; count?: number }>
  className?: string
}

/** Abas sublinhadas para seções de uma página. */
export function Tabs<T extends string>({ value, onChange, tabs, className }: TabsProps<T>) {
  return (
    <div role="tablist" className={cn('no-scrollbar -mx-1 flex gap-1 overflow-x-auto border-b border-line px-1', className)}>
      {tabs.map((t) => {
        const active = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn(
              'relative inline-flex h-10 shrink-0 items-center gap-1.5 px-2.5 text-[13.5px] font-medium transition-colors',
              active ? 'text-fg' : 'text-fg-3 hover:text-fg-2',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={cn('tnum rounded-full px-1.5 text-[11px]', active ? 'bg-primary-soft text-primary-ink' : 'bg-surface-3 text-fg-3')}>{t.count}</span>
            )}
            <span
              className={cn('absolute inset-x-2 -bottom-px h-0.5 rounded-full transition-opacity', active ? 'bg-primary opacity-100' : 'opacity-0')}
              aria-hidden
            />
          </button>
        )
      })}
    </div>
  )
}

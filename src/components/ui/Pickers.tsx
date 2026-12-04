import { Check } from 'lucide-react'
import { ICON_KEYS, IconByName } from '@/components/icons'
import { SWATCHES } from '@/domain/labels'
import { cn, isHexColor, readableOn } from '@/lib/utils'

export function ColorPicker({ value, onChange, swatches = SWATCHES, label = 'Cor' }: { value: string; onChange: (c: string) => void; swatches?: string[]; label?: string }) {
  const custom = !swatches.some((s) => s.toLowerCase() === value.toLowerCase())
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      {swatches.map((c) => {
        const active = c.toLowerCase() === value.toLowerCase()
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn(
              'flex size-7 items-center justify-center rounded-full transition-transform duration-150 hover:scale-110',
              active && 'ring-2 ring-fg ring-offset-2 ring-offset-surface',
            )}
            style={{ background: c }}
          >
            {active && <Check className="size-3.5" style={{ color: readableOn(c) }} strokeWidth={3} />}
          </button>
        )
      })}
      <label
        className={cn(
          'relative flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-line px-2.5 text-xs font-medium text-fg-2 hover:border-line-strong',
          custom && 'ring-2 ring-fg ring-offset-2 ring-offset-surface',
        )}
      >
        <span className="size-3.5 rounded-full border border-line" style={{ background: isHexColor(value) ? value : '#888' }} />
        Personalizar
        <input type="color" value={isHexColor(value) && value.length === 7 ? value : '#2f6bff'} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (v: string) => void; color: string }) {
  return (
    <div role="radiogroup" aria-label="Ícone" className="grid max-h-44 grid-cols-8 gap-1.5 overflow-y-auto rounded-ctl border border-line bg-surface-2 p-2 sm:grid-cols-10">
      {ICON_KEYS.map((k) => {
        const active = k === value
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={k}
            onClick={() => onChange(k)}
            className={cn('flex aspect-square items-center justify-center rounded-[8px] transition-colors [&>svg]:size-4', active ? 'text-white' : 'text-fg-2 hover:bg-surface-3')}
            style={active ? { background: color } : undefined}
          >
            <IconByName name={k} />
          </button>
        )
      })}
    </div>
  )
}

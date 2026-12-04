import { Table2, ChartColumn } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { IconByName } from '@/components/icons'
import { useSettings } from '@/hooks/useFinance'
import { formatMoney, formatPercent, type Cents } from '@/lib/money'
import { cn, readableOn } from '@/lib/utils'
import { IconButton } from '../ui/Button'
import { Money } from '../ui/Display'

/** Lê tokens CSS resolvidos (Recharts precisa de cores concretas). */
export function useChartColors() {
  const s = useSettings()
  const read = () => {
    const cs = getComputedStyle(document.documentElement)
    const v = (n: string) => cs.getPropertyValue(n).trim()
    return {
      grid: v('--grid') || '#1c2026',
      axis: v('--axis') || '#2d323b',
      text: v('--fg-3') || '#7d838e',
      fg: v('--fg') || '#f2f4f7',
      surface: v('--surface') || '#111317',
      pos: v('--pos') || '#199e70',
      neg: v('--neg') || '#d95926',
      primary: v('--primary') || s.primaryColor,
      accent: v('--accent') || s.accentColor,
      heroFg: v('--hero-fg') || '#ffffff',
    }
  }
  const [colors, setColors] = useState(read)
  useEffect(() => {
    const id = requestAnimationFrame(() => setColors(read()))
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.theme, s.monochrome, s.primaryColor, s.accentColor])
  useEffect(() => {
    const obs = new MutationObserver(() => setColors(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'style'] })
    return () => obs.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return colors
}

function useHidden() {
  return useSettings().hideValues
}

const compact = (v: number, hidden: boolean) => (hidden ? '•••' : formatMoney(v, { compact: true }))

// ---------------------------------------------------------------------------
// Tooltip
// ---------------------------------------------------------------------------

interface TipProps {
  active?: boolean
  label?: string | number
  payload?: ReadonlyArray<{ dataKey?: unknown; name?: ReactNode; value?: unknown; color?: string; payload?: unknown }>
  extra?: (p: Record<string, unknown>) => ReactNode
}

export function ChartTip({ active, payload, label, extra }: TipProps) {
  const hidden = useHidden()
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-[160px] rounded-ctl border border-line bg-surface px-3 py-2 text-[12.5px] shadow-pop">
      {label !== undefined && <p className="mb-1.5 font-medium text-fg">{String(label)}</p>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-fg-2">
              <span className="size-2 rounded-full" style={{ background: p.color }} aria-hidden />
              {p.name}
            </span>
            <span className="tnum font-medium text-fg">{hidden ? 'R$ ••••' : formatMoney(Number(p.value ?? 0))}</span>
          </div>
        ))}
      </div>
      {extra && payload[0]?.payload ? <div className="mt-1.5 border-t border-line pt-1.5">{extra(payload[0].payload as Record<string, unknown>)}</div> : null}
    </div>
  )
}

export function Legend({ items }: { items: Array<{ label: string; color: string; value?: ReactNode }> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} aria-hidden />
          {i.label}
          {i.value !== undefined && <span className="tnum font-medium text-fg">{i.value}</span>}
        </span>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Alternância gráfico/tabela (todo gráfico tem um gêmeo em tabela)
// ---------------------------------------------------------------------------

export function ChartOrTable({ chart, table, className }: { chart: ReactNode; table: ReactNode; className?: string }) {
  const [mode, setMode] = useState<'chart' | 'table'>('chart')
  return (
    <div className={cn('relative', className)}>
      <div className="absolute -top-11 right-0 z-[1]">
        <IconButton size="sm" label={mode === 'chart' ? 'Ver como tabela' : 'Ver como gráfico'} onClick={() => setMode(mode === 'chart' ? 'table' : 'chart')}>
          {mode === 'chart' ? <Table2 className="size-4" /> : <ChartColumn className="size-4" />}
        </IconButton>
      </div>
      {mode === 'chart' ? chart : <div className="max-h-[320px] overflow-auto">{table}</div>}
    </div>
  )
}

export function DataTable({ head, rows, align }: { head: string[]; rows: ReactNode[][]; align?: Array<'left' | 'right'> }) {
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="border-b border-line text-fg-3">
          {head.map((h, i) => (
            <th key={h} className={cn('py-2 font-medium', align?.[i] === 'right' ? 'text-right' : 'text-left')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="border-b border-line/60 last:border-0">
            {r.map((c, ci) => (
              <td key={ci} className={cn('tnum py-2', align?.[ci] === 'right' ? 'text-right' : 'text-left', ci === 0 ? 'text-fg' : 'text-fg-2')}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------------------
// Receitas x despesas
// ---------------------------------------------------------------------------

export interface FlowPoint {
  label: string
  income: Cents
  expense: Cents
}

export function CashflowChart({ data, height = 240 }: { data: FlowPoint[]; height?: number }) {
  const c = useChartColors()
  const hidden = useHidden()
  const rows = data.map((d) => ({ ...d, result: d.income - d.expense }))
  return (
    <ChartOrTable
      chart={
        <div>
          <Legend
            items={[
              { label: 'Receitas', color: c.pos },
              { label: 'Despesas', color: c.neg },
            ]}
          />
          <div style={{ height }} className="mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} barGap={2} barCategoryGap="24%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={c.grid} />
                <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.axis }} tick={{ fill: c.text, fontSize: 12 }} interval="preserveStartEnd" minTickGap={8} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: c.text, fontSize: 12 }} tickFormatter={(v: number) => compact(v, hidden)} width={hidden ? 36 : 72} />
                <Tooltip
                  cursor={{ fill: c.grid, opacity: 0.5 }}
                  content={(p) => (
                    <ChartTip
                      {...p}
                      extra={(row) => (
                        <div className="flex justify-between gap-4">
                          <span className="text-fg-3">Resultado</span>
                          <span className="tnum font-semibold text-fg">{hidden ? 'R$ ••••' : formatMoney(Number(row.result), { signDisplay: 'exceptZero' })}</span>
                        </div>
                      )}
                    />
                  )}
                />
                <Bar dataKey="income" name="Receitas" fill={c.pos} radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expense" name="Despesas" fill={c.neg} radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      }
      table={
        <DataTable
          head={['Período', 'Receitas', 'Despesas', 'Resultado']}
          align={['left', 'right', 'right', 'right']}
          rows={rows.map((r) => [r.label, <Money value={r.income} />, <Money value={r.expense} />, <Money value={r.result} signed />])}
        />
      }
    />
  )
}

// ---------------------------------------------------------------------------
// Área (patrimônio, evolução)
// ---------------------------------------------------------------------------

export function TrendArea({
  data,
  height = 220,
  color,
  name = 'Valor',
  minimal,
  stroke,
  gradientId = 'trend',
}: {
  data: Array<{ label: string; value: Cents }>
  height?: number
  color?: string
  name?: string
  minimal?: boolean
  stroke?: string
  gradientId?: string
}) {
  const c = useChartColors()
  const hidden = useHidden()
  const col = color ?? c.primary
  const chart = (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: minimal ? 0 : 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={col} stopOpacity={minimal ? 0.35 : 0.18} />
              <stop offset="100%" stopColor={col} stopOpacity={0} />
            </linearGradient>
          </defs>
          {!minimal && <CartesianGrid vertical={false} stroke={c.grid} />}
          <XAxis dataKey="label" hide={minimal} tickLine={false} axisLine={{ stroke: c.axis }} tick={{ fill: c.text, fontSize: 12 }} minTickGap={12} />
          <YAxis hide={minimal} tickLine={false} axisLine={false} tick={{ fill: c.text, fontSize: 12 }} tickFormatter={(v: number) => compact(v, hidden)} width={hidden ? 36 : 72} domain={['auto', 'auto']} />
          <Tooltip cursor={{ stroke: stroke ?? c.axis, strokeWidth: 1 }} content={(p) => <ChartTip {...p} />} />
          <Area type="monotone" dataKey="value" name={name} stroke={stroke ?? col} strokeWidth={2} fill={`url(#${gradientId})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: c.surface }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
  if (minimal) return chart
  return (
    <ChartOrTable
      chart={chart}
      table={<DataTable head={['Mês', name]} align={['left', 'right']} rows={data.map((d) => [d.label, <Money value={d.value} />])} />}
    />
  )
}

// ---------------------------------------------------------------------------
// Colunas simples (comparativo entre meses)
// ---------------------------------------------------------------------------

export function MonthColumns({ data, highlight, height = 200, name = 'Despesas' }: { data: Array<{ key: string; label: string; value: Cents }>; highlight?: string; height?: number; name?: string }) {
  const c = useChartColors()
  const hidden = useHidden()
  const avg = data.length ? Math.round(data.reduce((s, d) => s + d.value, 0) / data.length) : 0
  return (
    <ChartOrTable
      chart={
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="30%">
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.axis }} tick={{ fill: c.text, fontSize: 12 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fill: c.text, fontSize: 12 }} tickFormatter={(v: number) => compact(v, hidden)} width={hidden ? 36 : 72} />
              <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={(p) => <ChartTip {...p} />} />
              {avg > 0 && <ReferenceLine y={avg} stroke={c.text} strokeOpacity={0.6} label={{ value: 'média', position: 'insideTopRight', fill: c.text, fontSize: 11 }} />}
              <Bar dataKey="value" name={name} radius={[4, 4, 0, 0]} maxBarSize={24}>
                {data.map((d) => (
                  <Cell key={d.key} fill={d.key === highlight ? c.primary : c.axis} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      }
      table={<DataTable head={['Mês', name]} align={['left', 'right']} rows={data.map((d) => [d.label, <Money value={d.value} />])} />}
    />
  )
}

// ---------------------------------------------------------------------------
// Partes de um todo: barra segmentada + ranking
// ---------------------------------------------------------------------------

export interface SliceLike {
  id: string
  name: string
  color: string
  icon?: string
  amount: Cents
  share: number
}

const MONO_DARK = ['#fafafa', '#c4c4c4', '#9a9a9a', '#737373', '#555555', '#3d3d3d']
const MONO_LIGHT = ['#0a0a0a', '#3d3d3d', '#666666', '#8f8f8f', '#b3b3b3', '#d4d4d4']

/** No modo preto e branco, as partes ganham tons de cinza em ordem (os nomes continuam identificando cada uma). */
function useToned<T extends { color: string }>(items: T[]): T[] {
  const s = useSettings()
  useChartColors()
  if (!s.monochrome) return items
  const ramp = document.documentElement.dataset.theme === 'light' ? MONO_LIGHT : MONO_DARK
  return items.map((it, i) => ({ ...it, color: ramp[Math.min(i, ramp.length - 1)] }))
}

/** Barra segmentada alta (até 6 partes) com rótulo de participação quando cabe. */
export function SegmentedBar({ slices: raw, className }: { slices: SliceLike[]; className?: string }) {
  const slices = useToned(raw)
  if (!slices.length) return null
  return (
    <div className={cn('flex h-7 w-full gap-[2px] overflow-hidden rounded-[6px]', className)} role="img" aria-label={slices.map((s) => `${s.name} ${formatPercent(s.share, 0)}`).join(', ')}>
      {slices.map((s) => (
        <div
          key={s.id}
          title={`${s.name} · ${formatPercent(s.share, 1)}`}
          className="relative flex h-full min-w-[3px] items-center overflow-hidden rounded-[4px] px-1.5 text-[11px] font-semibold transition-[flex-grow] duration-500 ease-out-expo"
          style={{ flexGrow: Math.max(s.share, 0.004), flexBasis: 0, background: s.color, color: readableOn(s.color) }}
        >
          {s.share >= 0.09 && <span className="truncate">{formatPercent(s.share, 0)}</span>}
        </div>
      ))}
    </div>
  )
}

/** Ranking com barras finas — melhor que pizza para comparar valores próximos. */
export function RankedList({ items: raw, onSelect, emptyText = 'Sem gastos no período.' }: { items: SliceLike[]; onSelect?: (id: string) => void; emptyText?: string }) {
  const items = useToned(raw)
  const mono = useSettings().monochrome
  if (!items.length) return <p className="py-6 text-center text-[13px] text-fg-3">{emptyText}</p>
  const max = Math.max(...items.map((i) => i.amount))
  return (
    <ul className="space-y-3">
      {items.map((i) => {
        const Comp = onSelect ? 'button' : 'div'
        return (
          <li key={i.id}>
            <Comp type={onSelect ? 'button' : undefined} onClick={onSelect ? () => onSelect(i.id) : undefined} className={cn('block w-full text-left', onSelect && 'rounded-ctl hover:bg-surface-2/60')}>
              <div className="flex items-center gap-2.5">
                {i.icon ? (
                  <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-[8px] [&>svg]:size-3.5', mono && 'bg-surface-3 text-fg-2')} style={mono ? undefined : { background: `color-mix(in oklab, ${i.color} 16%, transparent)`, color: i.color }}>
                    <IconByName name={i.icon} />
                  </span>
                ) : (
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: i.color }} aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-fg">{i.name}</span>
                <Money value={i.amount} className="tnum shrink-0 text-right text-[13.5px] font-medium text-fg" />
              </div>
              <div className={cn('mt-1.5 flex items-center gap-2', i.icon ? 'ml-[38px]' : 'ml-5')}>
                <div className="h-1.5 flex-1 rounded-full bg-surface-3">
                  <div className="h-full rounded-full transition-[width] duration-500 ease-out-expo" style={{ width: `${max ? (i.amount / max) * 100 : 0}%`, background: i.color }} />
                </div>
                <span className="tnum w-9 shrink-0 text-right text-[11.5px] text-fg-3">{formatPercent(i.share, 0)}</span>
              </div>
            </Comp>
          </li>
        )
      })}
    </ul>
  )
}

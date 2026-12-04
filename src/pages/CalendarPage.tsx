import { ArrowDownLeft, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Layers, Lock, Receipt, Repeat, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { Money, PageHeader, Panel } from '@/components/ui/Display'
import { CALENDAR_TYPE_META, calendarEvents, type CalendarEvent, type CalendarEventType } from '@/domain/events'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addDays, addMonthKey, formatDate, formatMonth, monthEnd, monthKey, monthStart, startOfWeek, WEEKDAY_SHORT } from '@/lib/dates'
import { cn } from '@/lib/utils'

const TYPES = Object.keys(CALENDAR_TYPE_META) as CalendarEventType[]
const TYPE_ICON: Record<CalendarEventType, LucideIcon> = {
  invoice: CreditCard,
  closing: Lock,
  installments: Layers,
  income: ArrowDownLeft,
  recurring: Repeat,
  bill: Receipt,
}

/** Ícone do tipo de evento: no preto e branco fica neutro; na paleta colorida, ganha a cor do tipo. */
function TypeIcon({ type, mono, className }: { type: CalendarEventType; mono: boolean; className?: string }) {
  const I = TYPE_ICON[type]
  return <I className={cn('shrink-0', className)} style={mono ? undefined : { color: CALENDAR_TYPE_META[type].color }} aria-hidden />
}

export default function CalendarPage() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const navigate = useNavigate()
  const ws = data.settings.weekStartsOn
  const mono = data.settings.monochrome
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState(today)
  const [hidden, setHidden] = useState<Set<CalendarEventType>>(new Set())
  const month = addMonthKey(monthKey(today), offset)
  const gridStart = startOfWeek(monthStart(month), ws)
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  const weeks = days[35] > monthEnd(month) ? 5 : 6

  const events = useMemo(() => calendarEvents(data, d.cards, gridStart, addDays(gridStart, 41), today), [data, d.cards, gridStart, today])
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const e of events) {
      if (hidden.has(e.type)) continue
      map.set(e.date, [...(map.get(e.date) ?? []), e])
    }
    return map
  }, [events, hidden])
  const dayEvents = byDay.get(selected) ?? []
  const monthTotals = useMemo(() => {
    let outflow = 0
    let inflow = 0
    for (const e of events) {
      if (!e.date.startsWith(month) || hidden.has(e.type) || !e.amount || e.done) continue
      if (e.type === 'income') inflow += e.amount
      else if (e.type !== 'installments' && e.type !== 'closing') outflow += e.amount
    }
    return { inflow, outflow }
  }, [events, month, hidden])

  return (
    <div>
      <PageHeader title="Calendário financeiro" description="Vencimentos, recebimentos e parcelas do mês." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="p-3 md:p-4">
          <div className="mb-3 flex items-center gap-2">
            <h2 className="mr-auto text-[17px] font-semibold capitalize text-fg">{formatMonth(month, 'long')}</h2>
            <Button
              size="sm"
              variant="ghost"
              disabled={offset === 0}
              onClick={() => {
                setOffset(0)
                setSelected(today)
              }}
            >
              Hoje
            </Button>
            <IconButton label="Mês anterior" size="sm" onClick={() => setOffset((o) => o - 1)}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <IconButton label="Próximo mês" size="sm" onClick={() => setOffset((o) => o + 1)}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11.5px] font-medium text-fg-3">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="py-1">
                {WEEKDAY_SHORT[(i + ws) % 7]}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.slice(0, weeks * 7).map((day) => {
              const evs = byDay.get(day) ?? []
              const inMonth = day.startsWith(month)
              const isToday = day === today
              const isSel = day === selected
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelected(day)}
                  aria-label={`${formatDate(day, 'dayMonth')}${evs.length ? `, ${evs.length} eventos` : ''}`}
                  aria-pressed={isSel}
                  className={cn(
                    'flex min-h-[64px] flex-col rounded-ctl border p-1.5 text-left transition-colors md:min-h-[96px]',
                    isSel ? 'border-primary bg-primary-soft' : 'border-transparent hover:bg-surface-2',
                    !inMonth && 'opacity-45',
                  )}
                >
                  <span
                    className={cn(
                      'tnum flex size-6 items-center justify-center rounded-full text-[12.5px]',
                      isToday ? 'bg-primary font-semibold text-primary-fg' : 'text-fg-2',
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                  <span className="mt-1 hidden w-full space-y-0.5 md:block">
                    {evs.slice(0, 3).map((e) => (
                      <span key={e.key} className={cn('flex items-center gap-1 truncate text-[11px] leading-tight text-fg-2', e.done && 'line-through opacity-60')}>
                        <TypeIcon type={e.type} mono={mono} className="size-3 text-fg-3" />
                        <span className="truncate">{e.title}</span>
                      </span>
                    ))}
                    {evs.length > 3 && <span className="block text-[11px] text-fg-3">+{evs.length - 3}</span>}
                  </span>
                  <span className="mt-auto flex flex-wrap gap-0.5 md:hidden">
                    {evs.slice(0, 4).map((e) => (
                      <TypeIcon key={e.key} type={e.type} mono={mono} className="size-2.5 text-fg-3" />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
            {TYPES.map((t) => {
              const off = hidden.has(t)
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={!off}
                  onClick={() =>
                    setHidden((h) => {
                      const n = new Set(h)
                      if (off) n.delete(t)
                      else n.add(t)
                      return n
                    })
                  }
                  className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] transition-opacity', off ? 'border-line text-fg-3 opacity-50' : 'border-line-strong text-fg-2')}
                >
                  <TypeIcon type={t} mono={mono} className="size-3.5 text-fg-2" />
                  {CALENDAR_TYPE_META[t].label}
                </button>
              )
            })}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel className="p-4">
            <p className="text-[12.5px] text-fg-3">Previsto para {formatMonth(month, 'month')}</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <p className="text-[12px] text-fg-3">A pagar</p>
                <Money value={monthTotals.outflow} className="text-[16px] font-semibold text-fg" />
              </div>
              <div>
                <p className="text-[12px] text-fg-3">A receber</p>
                <Money value={monthTotals.inflow} className="text-[16px] font-semibold text-pos-ink" />
              </div>
            </div>
            <p className="mt-2 text-[11.5px] text-fg-3">Considera faturas pendentes, contas e assinaturas ainda não lançadas e salário.</p>
          </Panel>
          <Panel>
            <div className="border-b border-line px-4 py-3">
              <h3 className="text-[14.5px] font-semibold text-fg">{formatDate(selected, 'weekdayLong')}</h3>
              <p className="text-[12px] text-fg-3">{dayEvents.length ? `${dayEvents.length} evento(s)` : 'Nenhum evento'}</p>
            </div>
            <ul className="divide-y divide-line">
              {dayEvents.length === 0 && (
                <li className="flex flex-col items-center gap-2 px-4 py-8 text-center text-[13px] text-fg-3">
                  <CalendarDays className="size-5" aria-hidden />
                  Nada programado para este dia.
                </li>
              )}
              {dayEvents.map((e) => (
                <li key={e.key}>
                  <button type="button" onClick={() => navigate(e.link)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2/60">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-ctl bg-surface-3"><TypeIcon type={e.type} mono={mono} className="size-3.5 text-fg-2" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-[13.5px] font-medium text-fg', e.done && 'line-through opacity-60')}>{e.title}</span>
                      <span className="block text-[12px] text-fg-3">
                        {CALENDAR_TYPE_META[e.type].label}
                        {e.detail ? ` · ${e.detail}` : ''}
                      </span>
                    </span>
                    {e.amount !== undefined && <Money value={e.amount} className="tnum shrink-0 text-[13px] font-semibold text-fg" />}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  )
}

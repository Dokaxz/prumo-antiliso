import {
  addDays,
  addMonthKey,
  formatDate,
  formatMonth,
  keyParts,
  monthEnd,
  monthKey,
  monthKeyOf,
  monthRange,
  monthStart,
  parts,
  startOfWeek,
  weekday,
  WEEKDAY_SHORT,
  type ISODate,
  type MonthKey,
} from '@/lib/dates'
import type { Cents } from '@/lib/money'
import type { FlowRecord } from './ledger'
import type { Category, CreditCard, ID } from './model'

export type PeriodKind = 'week' | 'month' | 'quarter' | 'semester' | 'year'

export const PERIOD_LABEL: Record<PeriodKind, string> = {
  week: 'Semana',
  month: 'Mês',
  quarter: 'Trimestre',
  semester: 'Semestre',
  year: 'Ano',
}

export interface Bucket {
  key: string
  label: string
  start: ISODate
  end: ISODate
}

export interface PeriodRange {
  kind: PeriodKind
  offset: number
  start: ISODate
  end: ISODate
  label: string
  buckets: Bucket[]
  prevStart: ISODate
  prevEnd: ISODate
  months: MonthKey[]
}

function monthBuckets(keys: MonthKey[]): Bucket[] {
  return keys.map((k) => ({ key: k, label: formatMonth(k, 'monthShort').replace('.', ''), start: monthStart(k), end: monthEnd(k) }))
}

function monthsRange(kind: PeriodKind, first: MonthKey, count: number, offsetLabel: string): Omit<PeriodRange, 'offset'> {
  const last = addMonthKey(first, count - 1)
  const months = monthRange(first, last)
  const prevFirst = addMonthKey(first, -count)
  return {
    kind,
    start: monthStart(first),
    end: monthEnd(last),
    label: offsetLabel,
    buckets: monthBuckets(months),
    prevStart: monthStart(prevFirst),
    prevEnd: monthEnd(addMonthKey(prevFirst, count - 1)),
    months,
  }
}

export function periodRange(kind: PeriodKind, today: ISODate, offset = 0, weekStartsOn: 0 | 1 = 0): PeriodRange {
  const [y, m] = parts(today)
  switch (kind) {
    case 'week': {
      const start = addDays(startOfWeek(today, weekStartsOn), 7 * offset)
      const end = addDays(start, 6)
      const buckets: Bucket[] = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(start, i)
        return { key: d, label: `${WEEKDAY_SHORT[weekday(d)]} ${parts(d)[2]}`, start: d, end: d }
      })
      const months = monthRange(monthKey(start), monthKey(end))
      return {
        kind,
        offset,
        start,
        end,
        label: `${formatDate(start, 'dayMonthShort')} – ${formatDate(end, 'dayMonthShort')}`,
        buckets,
        prevStart: addDays(start, -7),
        prevEnd: addDays(end, -7),
        months,
      }
    }
    case 'month': {
      const key = addMonthKey(monthKey(today), offset)
      const [ky, km] = keyParts(key)
      const end = monthEnd(key)
      const lastDay = parts(end)[2]
      const buckets: Bucket[] = []
      for (let d = 1; d <= lastDay; d += 7) {
        const to = Math.min(d + 6, lastDay)
        buckets.push({
          key: `${key}-${d}`,
          label: `${d}–${to}`,
          start: `${key}-${String(d).padStart(2, '0')}`,
          end: `${key}-${String(to).padStart(2, '0')}`,
        })
      }
      const prev = monthKeyOf(ky, km - 1)
      return {
        kind,
        offset,
        start: monthStart(key),
        end,
        label: formatMonth(key, 'title'),
        buckets,
        prevStart: monthStart(prev),
        prevEnd: monthEnd(prev),
        months: [key],
      }
    }
    case 'quarter': {
      const total = y * 4 + Math.floor((m - 1) / 3) + offset
      const qy = Math.floor(total / 4)
      const qi = ((total % 4) + 4) % 4
      return { offset, ...monthsRange(kind, monthKeyOf(qy, qi * 3 + 1), 3, `${qi + 1}º trimestre de ${qy}`) }
    }
    case 'semester': {
      const total = y * 2 + Math.floor((m - 1) / 6) + offset
      const sy = Math.floor(total / 2)
      const si = ((total % 2) + 2) % 2
      return { offset, ...monthsRange(kind, monthKeyOf(sy, si * 6 + 1), 6, `${si + 1}º semestre de ${sy}`) }
    }
    case 'year': {
      const yy = y + offset
      return { offset, ...monthsRange(kind, monthKeyOf(yy, 1), 12, String(yy)) }
    }
  }
}

// ---------------------------------------------------------------------------
// Agregações
// ---------------------------------------------------------------------------

export function sumBetween(records: FlowRecord[], start: ISODate, end: ISODate): Cents {
  let s = 0
  for (const r of records) if (r.date >= start && r.date <= end) s += r.amount
  return s
}

export function bucketSums(records: FlowRecord[], buckets: Bucket[]): Cents[] {
  const out = buckets.map(() => 0)
  for (const r of records) {
    for (let i = 0; i < buckets.length; i++) {
      if (r.date >= buckets[i].start && r.date <= buckets[i].end) {
        out[i] += r.amount
        break
      }
    }
  }
  return out
}

export interface Slice {
  id: string
  name: string
  color: string
  icon?: string
  amount: Cents
  share: number
}

/** Agrupa por categoria; o que passar de `limit − 1` fatias vira "Outros". Só valores positivos. */
export function sliceByCategory(
  records: FlowRecord[],
  start: ISODate,
  end: ISODate,
  categories: Category[],
  limit = 6,
): { slices: Slice[]; all: Slice[]; total: Cents } {
  const byId = new Map<string, Cents>()
  for (const r of records) {
    if (r.date < start || r.date > end) continue
    const k = r.categoryId ?? 'none'
    byId.set(k, (byId.get(k) ?? 0) + r.amount)
  }
  const catMap = new Map(categories.map((c) => [c.id, c]))
  const all: Slice[] = [...byId.entries()]
    .filter(([, v]) => v > 0)
    .map(([id, amount]) => {
      const c = catMap.get(id)
      return { id, name: c?.name ?? 'Sem categoria', color: c?.color ?? '#8b93a1', icon: c?.icon, amount, share: 0 }
    })
    .sort((a, b) => b.amount - a.amount)
  const total = all.reduce((s, x) => s + x.amount, 0)
  for (const s of all) s.share = total ? s.amount / total : 0
  if (all.length <= limit) return { slices: all, all, total }
  const head = all.slice(0, limit - 1)
  const rest = all.slice(limit - 1)
  const restAmount = rest.reduce((s, x) => s + x.amount, 0)
  return {
    slices: [...head, { id: 'others', name: `Outras (${rest.length})`, color: '#8b93a1', amount: restAmount, share: total ? restAmount / total : 0 }],
    all,
    total,
  }
}

export function sliceByCard(records: FlowRecord[], start: ISODate, end: ISODate, cards: CreditCard[]): { slices: Slice[]; total: Cents } {
  const byId = new Map<ID, Cents>()
  for (const r of records) {
    if (r.source !== 'card' || !r.cardId || r.date < start || r.date > end) continue
    byId.set(r.cardId, (byId.get(r.cardId) ?? 0) + r.amount)
  }
  const slices: Slice[] = cards
    .map((c) => ({ id: c.id, name: c.nickname || c.name, color: c.appearance.color1, amount: byId.get(c.id) ?? 0, share: 0 }))
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount)
  const total = slices.reduce((s, x) => s + x.amount, 0)
  for (const s of slices) s.share = total ? s.amount / total : 0
  return { slices, total }
}

export interface MonthPoint {
  key: MonthKey
  label: string
  income: Cents
  expense: Cents
  result: Cents
}

export function monthlySeries(expenses: FlowRecord[], incomes: FlowRecord[], months: MonthKey[]): MonthPoint[] {
  const idx = new Map(months.map((k, i) => [k, i]))
  const pts: MonthPoint[] = months.map((k) => ({ key: k, label: formatMonth(k, 'short').replace('.', ''), income: 0, expense: 0, result: 0 }))
  for (const r of expenses) {
    const i = idx.get(monthKey(r.date))
    if (i !== undefined) pts[i].expense += r.amount
  }
  for (const r of incomes) {
    const i = idx.get(monthKey(r.date))
    if (i !== undefined) pts[i].income += r.amount
  }
  for (const p of pts) p.result = p.income - p.expense
  return pts
}

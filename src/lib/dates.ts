import { format as dfFormat } from 'date-fns'
import { ptBR } from 'date-fns/locale'

/** Datas do domínio são strings locais 'AAAA-MM-DD' — nunca sofrem com fuso horário. */
export type ISODate = string
/** Mês de referência 'AAAA-MM'. */
export type MonthKey = string

export type DateFormatPattern = 'dd/MM/yyyy' | 'dd/MM/yy' | "d 'de' MMM yyyy"

let datePattern: DateFormatPattern = 'dd/MM/yyyy'
export function setDatePattern(p: DateFormatPattern) {
  datePattern = p
}

const pad = (n: number) => String(n).padStart(2, '0')

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayISO(): ISODate {
  return toISO(new Date())
}

export function isISODate(s: unknown): s is ISODate {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
}

export function parts(iso: ISODate): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number)
  return [y, m, d]
}

export function toDate(iso: ISODate): Date {
  const [y, m, d] = parts(iso)
  return new Date(y, m - 1, d)
}

export function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate()
}

/** Cria data normalizando estouro de mês e limitando o dia ao tamanho do mês (31 → 28/29/30). */
export function makeDate(y: number, m: number, d: number): ISODate {
  const total = y * 12 + (m - 1)
  const ny = Math.floor(total / 12)
  const nm = (((total % 12) + 12) % 12) + 1
  const dd = Math.min(Math.max(1, d), daysInMonth(ny, nm))
  return `${ny}-${pad(nm)}-${pad(dd)}`
}

/** Soma meses mantendo o dia (ou o dia âncora), limitado ao fim do mês. */
export function addMonths(iso: ISODate, n: number, anchorDay?: number): ISODate {
  const [y, m, d] = parts(iso)
  return makeDate(y, m + n, anchorDay ?? d)
}

export function addDays(iso: ISODate, n: number): ISODate {
  const [y, m, d] = parts(iso)
  const t = Date.UTC(y, m - 1, d) + n * 86_400_000
  const dt = new Date(t)
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** Diferença em dias (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  const [ay, am, ad] = parts(a)
  const [by, bm, bd] = parts(b)
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000)
}

export function weekday(iso: ISODate): number {
  const [y, m, d] = parts(iso)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function startOfWeek(iso: ISODate, weekStartsOn: 0 | 1 = 0): ISODate {
  const wd = weekday(iso)
  const delta = (wd - weekStartsOn + 7) % 7
  return addDays(iso, -delta)
}

export function monthKey(iso: ISODate): MonthKey {
  return iso.slice(0, 7)
}

export function monthKeyOf(y: number, m: number): MonthKey {
  const total = y * 12 + (m - 1)
  const ny = Math.floor(total / 12)
  const nm = (((total % 12) + 12) % 12) + 1
  return `${ny}-${pad(nm)}`
}

export function keyParts(key: MonthKey): [number, number] {
  const [y, m] = key.split('-').map(Number)
  return [y, m]
}

export function addMonthKey(key: MonthKey, n: number): MonthKey {
  const [y, m] = keyParts(key)
  return monthKeyOf(y, m + n)
}

/** Diferença em meses (b − a). */
export function monthDiff(a: MonthKey, b: MonthKey): number {
  const [ay, am] = keyParts(a)
  const [by, bm] = keyParts(b)
  return (by - ay) * 12 + (bm - am)
}

export function monthStart(key: MonthKey): ISODate {
  return `${key}-01`
}

export function monthEnd(key: MonthKey): ISODate {
  const [y, m] = keyParts(key)
  return `${key}-${pad(daysInMonth(y, m))}`
}

export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = []
  const n = monthDiff(from, to)
  for (let i = 0; i <= n; i++) out.push(addMonthKey(from, i))
  return out
}

export function clampISO(iso: ISODate, min: ISODate, max: ISODate): ISODate {
  return iso < min ? min : iso > max ? max : iso
}

export function inRange(iso: ISODate, start: ISODate, end: ISODate): boolean {
  return iso >= start && iso <= end
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

export type DateStyle = 'default' | 'short' | 'dayMonth' | 'dayMonthShort' | 'long' | 'weekday' | 'weekdayLong'

export function formatDate(iso: ISODate | undefined | null, style: DateStyle = 'default'): string {
  if (!iso || !isISODate(iso)) return '—'
  const d = toDate(iso)
  switch (style) {
    case 'short':
      return dfFormat(d, 'dd/MM', { locale: ptBR })
    case 'dayMonth':
      return dfFormat(d, "d 'de' MMMM", { locale: ptBR })
    case 'dayMonthShort':
      return dfFormat(d, 'd MMM', { locale: ptBR }).replace('.', '')
    case 'long':
      return dfFormat(d, "d 'de' MMMM 'de' yyyy", { locale: ptBR })
    case 'weekday':
      return dfFormat(d, "EEE, d 'de' MMM", { locale: ptBR }).replace('.', '')
    case 'weekdayLong':
      return capitalize(dfFormat(d, "EEEE, d 'de' MMMM", { locale: ptBR }))
    default:
      return dfFormat(d, datePattern, { locale: ptBR }).replace('.', '')
  }
}

export type MonthStyle = 'long' | 'short' | 'month' | 'monthShort' | 'title'

export function formatMonth(key: MonthKey, style: MonthStyle = 'long'): string {
  const [y, m] = keyParts(key)
  const d = new Date(y, m - 1, 1)
  switch (style) {
    case 'short':
      return dfFormat(d, 'MMM/yy', { locale: ptBR })
    case 'month':
      return dfFormat(d, 'MMMM', { locale: ptBR })
    case 'monthShort':
      return dfFormat(d, 'MMM', { locale: ptBR })
    case 'title':
      return capitalize(dfFormat(d, 'MMMM yyyy', { locale: ptBR }))
    default:
      return dfFormat(d, "MMMM 'de' yyyy", { locale: ptBR })
  }
}

export function relativeDay(iso: ISODate, today: ISODate = todayISO()): string {
  const n = diffDays(today, iso)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  if (n > 1) return `em ${n} dias`
  return `há ${-n} dias`
}

export const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const WEEKDAY_INITIAL = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

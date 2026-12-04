/**
 * Dinheiro é sempre representado em CENTAVOS inteiros (number seguro até 2^53).
 * Toda soma/subtração é feita em inteiros — sem erros de ponto flutuante.
 * Divisões (parcelas, médias) usam funções que distribuem os centavos restantes.
 */
export type Cents = number

export type CurrencyCode = 'BRL' | 'USD' | 'EUR'

export const CURRENCIES: Record<CurrencyCode, { label: string; symbol: string }> = {
  BRL: { label: 'Real brasileiro', symbol: 'R$' },
  USD: { label: 'Dólar americano', symbol: 'US$' },
  EUR: { label: 'Euro', symbol: '€' },
}

let activeCurrency: CurrencyCode = 'BRL'

export function setActiveCurrency(code: CurrencyCode) {
  activeCurrency = code
}

export function getActiveCurrency(): CurrencyCode {
  return activeCurrency
}

const cache = new Map<string, Intl.NumberFormat>()

function formatter(currency: CurrencyCode, compact: boolean, signDisplay: Intl.NumberFormatOptions['signDisplay']) {
  const key = `${currency}|${compact}|${signDisplay}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency,
      signDisplay,
      ...(compact
        ? { notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 1 }
        : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    })
    cache.set(key, f)
  }
  return f
}

export interface MoneyFormatOptions {
  signDisplay?: 'auto' | 'always' | 'exceptZero' | 'never'
  compact?: boolean
  currency?: CurrencyCode
}

export function formatMoney(cents: Cents, opts: MoneyFormatOptions = {}): string {
  const f = formatter(opts.currency ?? activeCurrency, !!opts.compact, opts.signDisplay ?? 'auto')
  return f.format(cents / 100).replace(/ /g, ' ')
}

export interface MoneyParts {
  sign: string
  symbol: string
  integer: string
  decimal: string
  fraction: string
}

export function formatMoneyParts(cents: Cents, opts: MoneyFormatOptions = {}): MoneyParts {
  const f = formatter(opts.currency ?? activeCurrency, false, opts.signDisplay ?? 'auto')
  const out: MoneyParts = { sign: '', symbol: '', integer: '', decimal: ',', fraction: '00' }
  let fraction = ''
  for (const p of f.formatToParts(cents / 100)) {
    if (p.type === 'minusSign' || p.type === 'plusSign') out.sign = p.type === 'minusSign' ? '−' : '+'
    else if (p.type === 'currency') out.symbol = p.value
    else if (p.type === 'integer' || p.type === 'group') out.integer += p.value
    else if (p.type === 'decimal') out.decimal = p.value
    else if (p.type === 'fraction') fraction += p.value
  }
  out.fraction = fraction || '00'
  return out
}

/** Formata número simples (sem moeda) no padrão brasileiro. */
export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
}

/** Formata uma razão (0.153) como porcentagem ("15,3%"). */
export function formatPercent(ratio: number, digits = 1, signed = false): string {
  if (!Number.isFinite(ratio)) return '—'
  return new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(ratio)
}

/**
 * Converte texto digitado em centavos. Aceita "1.234,56", "1234,56", "1234.56",
 * "R$ 12", "-30,5". Retorna null quando não for um valor válido.
 * Arredondamento meio-para-cima na terceira casa decimal.
 */
export function parseMoney(input: string): Cents | null {
  if (typeof input !== 'string') return null
  const raw = input.trim()
  if (!raw) return null
  const negative = raw.includes('-') || raw.includes('−')
  const s = raw.replace(/[^\d,.]/g, '')
  if (!s || !/\d/.test(s)) return null
  let intPart = s
  let fracPart = ''
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma >= 0) {
    intPart = s.slice(0, lastComma)
    fracPart = s.slice(lastComma + 1)
  } else if (lastDot >= 0) {
    const after = s.slice(lastDot + 1)
    const dots = s.split('.').length - 1
    if (dots === 1 && after.length > 0 && after.length <= 2) {
      intPart = s.slice(0, lastDot)
      fracPart = after
    }
  }
  intPart = intPart.replace(/[.,]/g, '')
  fracPart = fracPart.replace(/[.,]/g, '')
  if (intPart.length > 13) return null
  const intVal = intPart ? parseInt(intPart, 10) : 0
  const frac2 = (fracPart + '00').slice(0, 2)
  let cents = intVal * 100 + parseInt(frac2, 10)
  if (fracPart.length > 2 && parseInt(fracPart[2], 10) >= 5) cents += 1
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

/** Representação editável ("1234,56") de um valor em centavos. */
export function centsToInput(cents: Cents): string {
  const neg = cents < 0
  const abs = Math.abs(cents)
  const int = Math.trunc(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  return `${neg ? '-' : ''}${int},${frac}`
}

/**
 * Divide um total em N parcelas inteiras. Os centavos que sobram vão para a
 * primeira parcela (padrão dos bancos brasileiros): 100,00 / 3 = 33,34 + 33,33 + 33,33.
 */
export function splitInstallments(total: Cents, n: number): Cents[] {
  const count = Math.max(1, Math.floor(n))
  const base = Math.trunc(total / count)
  const remainder = total - base * count
  const out = new Array<Cents>(count).fill(base)
  out[0] = base + remainder
  return out
}

export function sumCents(values: Iterable<Cents>): Cents {
  let total = 0
  for (const v of values) total += v
  return total
}

/** Multiplica centavos por um fator (ex.: 52/12) arredondando ao centavo mais próximo. */
export function scaleCents(cents: Cents, numerator: number, denominator = 1): Cents {
  return Math.round((cents * numerator) / denominator)
}

export function ratio(part: number, total: number): number {
  if (!total) return 0
  return part / total
}

export function clampCents(value: Cents, min: Cents, max: Cents): Cents {
  return Math.min(Math.max(value, min), max)
}

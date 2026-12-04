import { addMonthKey, diffDays, keyParts, makeDate, monthKeyOf, parts, type ISODate, type MonthKey } from '@/lib/dates'
import { splitInstallments, sumCents, type Cents } from '@/lib/money'
import type { CardEntry, CardEntryType, CreditCard, ID, InvoicePayment } from './model'

/**
 * MOTOR DE FATURAS
 *
 * Uma fatura é identificada pelo cartão + mês do VENCIMENTO ('AAAA-MM').
 *  - Vencimento: dia `dueDay` do mês da fatura (limitado ao fim do mês).
 *  - Fechamento: dia `closingDay`. Se o fechamento for antes do vencimento no calendário
 *    (ex.: fecha 3, vence 10) ele acontece no mesmo mês; caso contrário (ex.: fecha 28,
 *    vence 5) acontece no mês anterior.
 *  - Período de compras: do fechamento anterior (inclusive) até o fechamento (exclusive).
 *    Compras feitas NO dia do fechamento ou depois entram na fatura seguinte — por isso
 *    o "melhor dia de compra" é o próprio dia do fechamento.
 *  - Parcelas: a 1ª parcela vai para a fatura da data da compra; a parcela i vai i meses depois.
 *  - Limite comprometido = tudo que foi lançado (inclusive parcelas futuras) − pagamentos.
 *  - Pagamento de fatura NÃO é despesa: é a quitação de compras já contabilizadas.
 */

type CardDays = Pick<CreditCard, 'closingDay' | 'dueDay'>

export function dueDateOf(card: CardDays, key: MonthKey): ISODate {
  const [y, m] = keyParts(key)
  return makeDate(y, m, card.dueDay)
}

export function closingDateOf(card: CardDays, key: MonthKey): ISODate {
  const [y, m] = keyParts(key)
  return card.closingDay < card.dueDay ? makeDate(y, m, card.closingDay) : makeDate(y, m - 1, card.closingDay)
}

export function periodStartOf(card: CardDays, key: MonthKey): ISODate {
  return closingDateOf(card, addMonthKey(key, -1))
}

/** Fatura em que cai uma compra feita em `date`. */
export function invoiceKeyForDate(card: CardDays, date: ISODate): MonthKey {
  const [y, m] = parts(date)
  const k0 = card.closingDay < card.dueDay ? monthKeyOf(y, m) : monthKeyOf(y, m + 1)
  return date < closingDateOf(card, k0) ? k0 : addMonthKey(k0, 1)
}

/** Melhor dia de compra: compras a partir do fechamento só vencem na fatura seguinte. */
export function bestPurchaseDay(card: CardDays): number {
  return card.closingDay
}

export interface InvoiceItem {
  id: string
  entryId: ID
  cardId: ID
  invoiceKey: MonthKey
  type: CardEntryType
  /** Com sinal: positivo = débito na fatura, negativo = crédito (estorno/ajuste a favor). */
  amount: Cents
  description: string
  categoryId: ID
  purchaseDate: ISODate
  installment: number
  installments: number
  recurringId?: ID
}

export function firstInvoiceKey(card: CardDays, entry: Pick<CardEntry, 'date' | 'invoiceOverride'>): MonthKey {
  return entry.invoiceOverride ?? invoiceKeyForDate(card, entry.date)
}

export function entrySign(entry: Pick<CardEntry, 'type' | 'adjustment'>): 1 | -1 {
  if (entry.type === 'refund') return -1
  if (entry.type === 'adjustment' && entry.adjustment === 'credit') return -1
  return 1
}

/** Expande um lançamento do cartão nos itens de fatura (uma linha por parcela). */
export function expandEntry(card: CardDays & { id: ID }, entry: CardEntry): InvoiceItem[] {
  const first = firstInvoiceKey(card, entry)
  const base = {
    entryId: entry.id,
    cardId: card.id,
    type: entry.type,
    description: entry.description,
    categoryId: entry.categoryId,
    purchaseDate: entry.date,
    recurringId: entry.recurringId,
  }
  if (entry.type === 'purchase') {
    const n = Math.max(1, entry.installments)
    return splitInstallments(entry.amount, n).map((amount, i) => ({
      ...base,
      id: `${entry.id}:${i + 1}`,
      invoiceKey: addMonthKey(first, i),
      amount,
      installment: i + 1,
      installments: n,
    }))
  }
  return [{ ...base, id: `${entry.id}:1`, invoiceKey: first, amount: entrySign(entry) * entry.amount, installment: 1, installments: 1 }]
}

export type InvoiceStatus = 'future' | 'open' | 'closed' | 'overdue' | 'paid'

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  future: 'Futura',
  open: 'Aberta',
  closed: 'Fechada',
  overdue: 'Vencida',
  paid: 'Paga',
}

export interface Invoice {
  cardId: ID
  key: MonthKey
  periodStart: ISODate
  closingDate: ISODate
  dueDate: ISODate
  items: InvoiceItem[]
  payments: InvoicePayment[]
  charges: Cents
  credits: Cents
  total: Cents
  paid: Cents
  pending: Cents
  status: InvoiceStatus
}

export function invoiceStatus(
  inv: Pick<Invoice, 'periodStart' | 'closingDate' | 'dueDate' | 'total' | 'pending'>,
  today: ISODate,
): InvoiceStatus {
  if (inv.total > 0 && inv.pending <= 0) return 'paid'
  if (today < inv.periodStart) return 'future'
  if (today < inv.closingDate) return 'open'
  if (inv.total <= 0) return 'paid'
  if (today <= inv.dueDate) return 'closed'
  return 'overdue'
}

function makeInvoice(card: CreditCard, key: MonthKey, items: InvoiceItem[], payments: InvoicePayment[], today: ISODate): Invoice {
  const charges = sumCents(items.filter((i) => i.amount > 0).map((i) => i.amount))
  const credits = -sumCents(items.filter((i) => i.amount < 0).map((i) => i.amount))
  const total = charges - credits
  const paid = sumCents(payments.map((p) => p.amount))
  const pending = Math.max(0, total - paid)
  const inv = {
    cardId: card.id,
    key,
    periodStart: periodStartOf(card, key),
    closingDate: closingDateOf(card, key),
    dueDate: dueDateOf(card, key),
    items: [...items].sort((a, b) => (a.purchaseDate < b.purchaseDate ? 1 : a.purchaseDate > b.purchaseDate ? -1 : 0)),
    payments: [...payments].sort((a, b) => (a.date < b.date ? 1 : -1)),
    charges,
    credits,
    total,
    paid,
    pending,
    status: 'open' as InvoiceStatus,
  }
  inv.status = invoiceStatus(inv, today)
  return inv
}

/** Todas as faturas de um cartão (anteriores, atual e futuras), em ordem cronológica. */
export function buildInvoices(card: CreditCard, entries: CardEntry[], payments: InvoicePayment[], today: ISODate): Invoice[] {
  const byKey = new Map<MonthKey, { items: InvoiceItem[]; payments: InvoicePayment[] }>()
  const bucket = (k: MonthKey) => {
    let b = byKey.get(k)
    if (!b) {
      b = { items: [], payments: [] }
      byKey.set(k, b)
    }
    return b
  }
  for (const e of entries) if (e.cardId === card.id) for (const it of expandEntry(card, e)) bucket(it.invoiceKey).items.push(it)
  for (const p of payments) if (p.cardId === card.id) bucket(p.invoiceKey).payments.push(p)
  bucket(invoiceKeyForDate(card, today))
  return [...byKey.keys()].sort().map((k) => {
    const b = byKey.get(k)!
    return makeInvoice(card, k, b.items, b.payments, today)
  })
}

export interface CardSummary {
  card: CreditCard
  invoices: Invoice[]
  current: Invoice
  nextToPay?: Invoice
  overdue: Invoice[]
  limitUsed: Cents
  limitAvailable: Cents
  usage: number
  /** Pendente nas faturas aberta, fechadas e vencidas. */
  openAmount: Cents
  /** Pendente em faturas futuras (parcelas a vencer). */
  futureAmount: Cents
  bestDay: number
  daysToClose: number
}

export function summarizeCard(card: CreditCard, entries: CardEntry[], payments: InvoicePayment[], today: ISODate): CardSummary {
  const invoices = buildInvoices(card, entries, payments, today)
  const currentKey = invoiceKeyForDate(card, today)
  const current = invoices.find((i) => i.key === currentKey)!
  const totalItems = sumCents(invoices.map((i) => i.total))
  const totalPaid = sumCents(invoices.map((i) => i.paid))
  const limitUsed = Math.max(0, totalItems - totalPaid)
  const payable = invoices.filter((i) => i.pending > 0)
  const nonFuture = payable.filter((i) => i.status !== 'future')
  const nextToPay = [...nonFuture].sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0] ?? payable[0]
  return {
    card,
    invoices,
    current,
    nextToPay,
    overdue: invoices.filter((i) => i.status === 'overdue'),
    limitUsed,
    limitAvailable: card.limit - limitUsed,
    usage: card.limit > 0 ? limitUsed / card.limit : limitUsed > 0 ? 1 : 0,
    openAmount: sumCents(nonFuture.map((i) => i.pending)),
    futureAmount: sumCents(payable.filter((i) => i.status === 'future').map((i) => i.pending)),
    bestDay: bestPurchaseDay(card),
    daysToClose: diffDays(today, current.closingDate),
  }
}

/** Dívida total do cartão em uma data (para o patrimônio líquido): tudo lançado até a data − pagamentos até a data. */
export function cardDebtAt(card: CreditCard, entries: CardEntry[], payments: InvoicePayment[], date: ISODate): Cents {
  let debt = 0
  for (const e of entries) {
    if (e.cardId !== card.id || e.date > date) continue
    debt += entrySign(e) * e.amount
  }
  for (const p of payments) if (p.cardId === card.id && p.date <= date) debt -= p.amount
  return Math.max(0, debt)
}

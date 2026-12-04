import { addDays, addMonths, parts, type ISODate } from '@/lib/dates'
import { scaleCents, type Cents } from '@/lib/money'
import { nowStamp, stableId } from '@/lib/utils'
import type { AppData, CardEntry, Frequency, Recurring, Transaction } from './model'

/**
 * RECORRÊNCIAS (assinaturas, contas fixas e receitas fixas)
 * `nextDate` é a próxima cobrança ainda não lançada. Com "lançar automaticamente",
 * cada ocorrência vencida (nextDate <= hoje) vira um lançamento real — na conta
 * (Transaction) ou no cartão (CardEntry, entrando na fatura correta) — e `nextDate` avança.
 * O histórico de uma recorrência são os lançamentos com `recurringId`.
 */

export function anchorDayOf(rec: Pick<Recurring, 'startDate'>): number {
  return parts(rec.startDate)[2]
}

export function advance(date: ISODate, freq: Frequency, anchorDay: number): ISODate {
  switch (freq) {
    case 'weekly':
      return addDays(date, 7)
    case 'biweekly':
      return addDays(date, 14)
    case 'monthly':
      return addMonths(date, 1, anchorDay)
    case 'bimonthly':
      return addMonths(date, 2, anchorDay)
    case 'quarterly':
      return addMonths(date, 3, anchorDay)
    case 'semiannual':
      return addMonths(date, 6, anchorDay)
    case 'yearly':
      return addMonths(date, 12, anchorDay)
  }
}

/** Valor mensal equivalente (para totais de assinaturas). */
export function monthlyEquivalent(amount: Cents, freq: Frequency): Cents {
  switch (freq) {
    case 'weekly':
      return scaleCents(amount, 52, 12)
    case 'biweekly':
      return scaleCents(amount, 26, 12)
    case 'monthly':
      return amount
    case 'bimonthly':
      return scaleCents(amount, 1, 2)
    case 'quarterly':
      return scaleCents(amount, 1, 3)
    case 'semiannual':
      return scaleCents(amount, 1, 6)
    case 'yearly':
      return scaleCents(amount, 1, 12)
  }
}

/** Próximas ocorrências (ainda não lançadas) dentro do intervalo. */
export function occurrences(rec: Recurring, from: ISODate, to: ISODate, limit = 400): ISODate[] {
  const out: ISODate[] = []
  const anchor = anchorDayOf(rec)
  let d = rec.nextDate
  let guard = 0
  while (d <= to && guard < limit) {
    if (rec.endDate && d > rec.endDate) break
    if (d >= from) out.push(d)
    d = advance(d, rec.frequency, anchor)
    guard++
  }
  return out
}

export function recurringType(rec: Pick<Recurring, 'kind'>): 'income' | 'expense' {
  return rec.kind === 'income' ? 'income' : 'expense'
}

/** Gera o lançamento real de uma ocorrência. Retorna null se a origem não existir mais. */
export function postingFor(
  data: Pick<AppData, 'accounts' | 'cards'>,
  rec: Recurring,
  date: ISODate,
): { transaction?: Transaction; cardEntry?: CardEntry } | null {
  if (rec.source.kind === 'card') {
    const cardId = rec.source.cardId
    if (!data.cards.some((c) => c.id === cardId)) return null
    return {
      cardEntry: {
        id: stableId(`rec:${rec.id}:${date}`),
        cardId,
        type: 'purchase',
        description: rec.name,
        amount: rec.amount,
        date,
        categoryId: rec.categoryId,
        installments: 1,
        tags: [],
        recurringId: rec.id,
        createdAt: nowStamp(),
      },
    }
  }
  const accountId = rec.source.accountId
  if (!data.accounts.some((a) => a.id === accountId)) return null
  const type = recurringType(rec)
  return {
    transaction: {
      id: stableId(`rec:${rec.id}:${date}`),
      type,
      description: rec.name,
      amount: rec.amount,
      date,
      categoryId: rec.categoryId,
      accountId,
      paymentMethod: rec.paymentMethod ?? (type === 'income' ? 'transfer' : 'auto_debit'),
      status: 'paid',
      tags: [],
      attachments: [],
      recurringId: rec.id,
      createdAt: nowStamp(),
    },
  }
}

export interface Materialized {
  transactions: Transaction[]
  cardEntries: CardEntry[]
  recurrings: Recurring[]
}

/** Lança automaticamente as ocorrências vencidas das recorrências com "lançar automaticamente". */
export function materializeRecurrings(data: AppData, today: ISODate, maxPerItem = 120): Materialized {
  const out: Materialized = { transactions: [], cardEntries: [], recurrings: [] }
  for (const rec of data.recurrings) {
    if (!rec.active || !rec.autoPost || rec.nextDate > today) continue
    const anchor = anchorDayOf(rec)
    let d = rec.nextDate
    let count = 0
    let active: boolean = rec.active
    while (d <= today && count < maxPerItem) {
      if (rec.endDate && d > rec.endDate) {
        active = false
        break
      }
      const posting = postingFor(data, rec, d)
      if (!posting) {
        active = false
        break
      }
      if (posting.transaction) out.transactions.push(posting.transaction)
      if (posting.cardEntry) out.cardEntries.push(posting.cardEntry)
      d = advance(d, rec.frequency, anchor)
      count++
    }
    if (rec.endDate && d > rec.endDate) active = false
    out.recurrings.push({ ...rec, nextDate: d, active })
  }
  return out
}

import { addDays, formatMonth, type ISODate } from '@/lib/dates'
import type { Cents } from '@/lib/money'
import type { CardSummary } from './invoices'
import type { AppData } from './model'
import { occurrences } from './recurring'

// ---------------------------------------------------------------------------
// Próximos vencimentos
// ---------------------------------------------------------------------------

export type UpcomingKind = 'invoice' | 'bill' | 'income' | 'subscription'

export interface UpcomingItem {
  key: string
  kind: UpcomingKind
  date: ISODate
  title: string
  subtitle: string
  amount: Cents
  overdue: boolean
  link: string
  /** Para contas a pagar pendentes: id da transação (permite "marcar como paga"). */
  transactionId?: string
  recurringId?: string
  cardId?: string
  invoiceKey?: string
}

export function upcomingItems(
  data: AppData,
  cards: CardSummary[],
  today: ISODate,
  horizonDays = 30,
): UpcomingItem[] {
  const limit = addDays(today, horizonDays)
  const out: UpcomingItem[] = []
  for (const cs of cards) {
    for (const inv of cs.invoices) {
      if (inv.pending <= 0 || inv.status === 'future' || inv.dueDate > limit) continue
      out.push({
        key: `invoice:${cs.card.id}:${inv.key}`,
        kind: 'invoice',
        date: inv.dueDate,
        title: `Fatura ${cs.card.nickname || cs.card.name}`,
        subtitle: `${formatMonth(inv.key, 'month')} · ${inv.status === 'open' ? 'aberta' : inv.status === 'overdue' ? 'vencida' : 'fechada'}`,
        amount: inv.pending,
        overdue: inv.status === 'overdue',
        link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
        cardId: cs.card.id,
        invoiceKey: inv.key,
      })
    }
  }
  for (const t of data.transactions) {
    if (t.status !== 'pending' || t.date > limit) continue
    out.push({
      key: `tx:${t.id}`,
      kind: t.type === 'income' ? 'income' : 'bill',
      date: t.date,
      title: t.description,
      subtitle: t.type === 'income' ? 'A receber' : 'Conta a pagar',
      amount: t.amount,
      overdue: t.date < today,
      link: `/movimentacoes?id=${t.id}`,
      transactionId: t.id,
    })
  }
  for (const r of data.recurrings) {
    if (!r.active) continue
    for (const d of occurrences(r, '0000-01-01', limit, 12)) {
      out.push({
        key: `rec:${r.id}:${d}`,
        kind: r.kind === 'income' ? 'income' : 'subscription',
        date: d,
        title: r.name,
        subtitle: r.kind === 'income' ? 'Receita recorrente' : r.kind === 'bill' ? 'Conta fixa' : 'Assinatura',
        amount: r.amount,
        overdue: d < today,
        link: `/recorrentes?id=${r.id}`,
        recurringId: r.id,
      })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title)))
}

// ---------------------------------------------------------------------------
// Calendário financeiro
// ---------------------------------------------------------------------------

export type CalendarEventType = 'invoice' | 'closing' | 'income' | 'recurring' | 'bill' | 'installments'

export const CALENDAR_TYPE_META: Record<CalendarEventType, { label: string; color: string }> = {
  invoice: { label: 'Vencimento de fatura', color: '#2a78d6' },
  closing: { label: 'Fechamento de fatura', color: '#8b93a1' },
  installments: { label: 'Parcelas futuras', color: '#6250d6' },
  income: { label: 'Recebimentos', color: '#1baf7a' },
  recurring: { label: 'Contas e assinaturas', color: '#e87ba4' },
  bill: { label: 'Pagamentos programados', color: '#eda100' },
}

export interface CalendarEvent {
  key: string
  date: ISODate
  type: CalendarEventType
  title: string
  detail?: string
  amount?: Cents
  link: string
  done?: boolean
}

export function calendarEvents(
  data: AppData,
  cards: CardSummary[],
  from: ISODate,
  to: ISODate,
  today: ISODate,
): CalendarEvent[] {
  const out: CalendarEvent[] = []
  for (const cs of cards) {
    const name = cs.card.nickname || cs.card.name
    for (const inv of cs.invoices) {
      if (inv.dueDate >= from && inv.dueDate <= to && inv.total > 0) {
        out.push({
          key: `inv:${cs.card.id}:${inv.key}`,
          date: inv.dueDate,
          type: 'invoice',
          title: `Fatura ${name}`,
          detail: inv.pending > 0 ? `Pendente` : 'Paga',
          amount: inv.pending > 0 ? inv.pending : inv.total,
          link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
          done: inv.pending <= 0,
        })
        const parcels = inv.items.filter((i) => i.installments > 1 && i.installment > 1)
        if (parcels.length && inv.dueDate > today) {
          out.push({
            key: `parc:${cs.card.id}:${inv.key}`,
            date: inv.dueDate,
            type: 'installments',
            title: `${parcels.length} ${parcels.length === 1 ? 'parcela' : 'parcelas'} · ${name}`,
            detail: parcels.slice(0, 3).map((p) => `${p.description} ${p.installment}/${p.installments}`).join(' · '),
            amount: parcels.reduce((s, p) => s + p.amount, 0),
            link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
          })
        }
      }
      if (inv.closingDate >= from && inv.closingDate <= to) {
        out.push({
          key: `close:${cs.card.id}:${inv.key}`,
          date: inv.closingDate,
          type: 'closing',
          title: `Fechamento ${name}`,
          link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
        })
      }
    }
    // faturas futuras sem lançamentos ainda não existem — mostra o fechamento do período corrente
  }
  for (const t of data.transactions) {
    if (t.status !== 'pending' || t.date < from || t.date > to) continue
    out.push({
      key: `tx:${t.id}`,
      date: t.date,
      type: t.type === 'income' ? 'income' : 'bill',
      title: t.description,
      detail: t.type === 'income' ? 'A receber' : 'A pagar',
      amount: t.amount,
      link: `/movimentacoes?id=${t.id}`,
    })
  }
  for (const r of data.recurrings) {
    if (!r.active) continue
    for (const d of occurrences(r, from, to, 400)) {
      out.push({
        key: `rec:${r.id}:${d}`,
        date: d,
        type: r.kind === 'income' ? 'income' : 'recurring',
        title: r.name,
        detail: r.kind === 'income' ? 'Receita recorrente' : r.kind === 'bill' ? 'Conta fixa' : 'Assinatura',
        amount: r.amount,
        link: `/recorrentes?id=${r.id}`,
      })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

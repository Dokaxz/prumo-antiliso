import { diffDays, formatDate, formatMonth, monthKey, relativeDay, type ISODate } from '@/lib/dates'
import { formatMoney, formatPercent } from '@/lib/money'
import type { CardSummary } from './invoices'
import type { AppData, NotificationPrefs } from './model'
import type { BudgetStatus, GoalProgress } from './planning'

export type AlertSeverity = 'info' | 'warning' | 'critical' | 'success'

export type AlertType =
  | 'invoice'
  | 'bill'
  | 'card_limit'
  | 'budget'
  | 'subscription'
  | 'goal'

export interface Alert {
  id: string
  type: AlertType
  severity: AlertSeverity
  title: string
  message: string
  date?: ISODate
  link: string
}

const SEVERITY_ORDER: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2, success: 3 }

export function computeAlerts(
  data: AppData,
  ctx: { cards: CardSummary[]; budgets: BudgetStatus[]; goals: GoalProgress[] },
  today: ISODate,
  prefs: NotificationPrefs,
): Alert[] {
  const out: Alert[] = []
  const month = monthKey(today)

  if (prefs.invoices) {
    for (const cs of ctx.cards) {
      const name = cs.card.nickname || cs.card.name
      for (const inv of cs.invoices) {
        if (inv.pending <= 0) continue
        if (inv.status === 'overdue') {
          out.push({
            id: `inv-overdue:${cs.card.id}:${inv.key}`,
            type: 'invoice',
            severity: 'critical',
            title: `Fatura ${name} vencida`,
            message: `${formatMoney(inv.pending)} pendentes desde ${formatDate(inv.dueDate)}.`,
            date: inv.dueDate,
            link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
          })
        } else if (inv.status !== 'future') {
          const days = diffDays(today, inv.dueDate)
          if (days <= prefs.invoiceDays) {
            out.push({
              id: `inv-due:${cs.card.id}:${inv.key}`,
              type: 'invoice',
              severity: days <= 1 ? 'critical' : 'warning',
              title: `Fatura ${name} vence ${relativeDay(inv.dueDate, today)}`,
              message: `Fatura de ${formatMonth(inv.key, 'month')}: ${formatMoney(inv.pending)} a pagar.`,
              date: inv.dueDate,
              link: `/cartoes/${cs.card.id}?fatura=${inv.key}`,
            })
          }
        }
      }
    }
  }

  if (prefs.bills) {
    for (const t of data.transactions) {
      if (t.status !== 'pending' || t.type !== 'expense') continue
      const days = diffDays(today, t.date)
      if (days < 0) {
        out.push({
          id: `bill-late:${t.id}`,
          type: 'bill',
          severity: 'critical',
          title: `${t.description} está atrasada`,
          message: `${formatMoney(t.amount)} venceu ${relativeDay(t.date, today)}.`,
          date: t.date,
          link: `/movimentacoes?id=${t.id}`,
        })
      } else if (days <= prefs.billDays) {
        out.push({
          id: `bill-due:${t.id}`,
          type: 'bill',
          severity: 'warning',
          title: `${t.description} vence ${relativeDay(t.date, today)}`,
          message: `Conta a pagar de ${formatMoney(t.amount)}.`,
          date: t.date,
          link: `/movimentacoes?id=${t.id}`,
        })
      }
    }
  }

  if (prefs.cardLimit) {
    for (const cs of ctx.cards) {
      if (cs.card.status === 'cancelled' || cs.card.limit <= 0) continue
      const level = cs.usage >= 1 ? 'full' : cs.usage * 100 >= prefs.cardLimitPercent ? 'high' : null
      if (!level) continue
      const name = cs.card.nickname || cs.card.name
      out.push({
        id: `limit:${cs.card.id}:${level}:${month}`,
        type: 'card_limit',
        severity: level === 'full' ? 'critical' : 'warning',
        title: level === 'full' ? `Limite do ${name} esgotado` : `Limite do ${name} quase no fim`,
        message: `${formatPercent(cs.usage, 0)} usado · disponível ${formatMoney(Math.max(0, cs.limitAvailable))}.`,
        link: `/cartoes/${cs.card.id}`,
      })
    }
  }

  if (prefs.budgets) {
    for (const b of ctx.budgets) {
      if (b.level === 'ok') continue
      const what = b.category ? `Orçamento de ${b.category.name}` : 'Orçamento mensal'
      out.push({
        id: `budget:${b.budget.id}:${month}:${b.level}`,
        type: 'budget',
        severity: b.level === 'exceeded' ? 'critical' : 'warning',
        title: b.level === 'exceeded' ? `${what} ultrapassado` : `${what} perto do limite`,
        message: `${formatMoney(b.spent)} de ${formatMoney(b.limit)} (${formatPercent(b.pct, 0)}).`,
        link: '/planejamento',
      })
    }
  }

  if (prefs.subscriptions) {
    for (const r of data.recurrings) {
      if (!r.active || r.kind === 'income') continue
      const days = diffDays(today, r.nextDate)
      if (!r.autoPost && days <= 0) {
        out.push({
          id: `rec-pending:${r.id}:${r.nextDate}`,
          type: 'subscription',
          severity: 'warning',
          title: `Registrar cobrança de ${r.name}`,
          message: `${formatMoney(r.amount)} com vencimento ${relativeDay(r.nextDate, today)}.`,
          date: r.nextDate,
          link: `/recorrentes?id=${r.id}`,
        })
      } else if (days >= 0 && days <= r.alertDays) {
        out.push({
          id: `rec-due:${r.id}:${r.nextDate}`,
          type: 'subscription',
          severity: 'info',
          title: `${r.name} cobra ${relativeDay(r.nextDate, today)}`,
          message: `${formatMoney(r.amount)}${r.autoPost ? ' · lançamento automático' : ''}.`,
          date: r.nextDate,
          link: `/recorrentes?id=${r.id}`,
        })
      }
    }
  }

  if (prefs.goals) {
    for (const g of ctx.goals) {
      if (g.goal.archived || g.status !== 'achieved') continue
      out.push({
        id: `goal:${g.goal.id}`,
        type: 'goal',
        severity: 'success',
        title: `Meta atingida: ${g.goal.name}`,
        message: `Você chegou a ${formatMoney(g.current)}.`,
        link: '/planejamento',
      })
    }
  }

  const dismissed = data.meta.dismissedAlerts
  return out
    .filter((a) => !dismissed[a.id])
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.date ?? '').localeCompare(b.date ?? ''))
}

import { monthKey, type ISODate } from '@/lib/dates'
import type { Cents } from '@/lib/money'
import { computeAlerts, type Alert } from './alerts'
import { upcomingItems, type UpcomingItem } from './events'
import { summarizeCard, type CardSummary } from './invoices'
import { summarizeInvestment, type InvestmentSummary } from './investments'
import { accountBalances, expenseRecords, incomeRecords, netWorthAt, type FlowRecord, type NetWorth } from './ledger'
import type { Account, AppData, Category, CreditCard, ID } from './model'
import { budgetStatuses, goalProgress, type BudgetStatus, type GoalProgress } from './planning'

export interface Derived {
  today: ISODate
  categoryById: Map<ID, Category>
  accountById: Map<ID, Account>
  cardById: Map<ID, CreditCard>
  balances: Map<ID, Cents>
  /** Soma das contas marcadas "incluir no total" (contas, carteiras e dinheiro). */
  totalBalance: Cents
  /** Apenas contas corrente e poupança. */
  bankBalance: Cents
  cards: CardSummary[]
  cardSummary: Map<ID, CardSummary>
  /** Todas as despesas reconhecidas (contas e cartões). */
  expenses: FlowRecord[]
  incomes: FlowRecord[]
  investments: InvestmentSummary[]
  investmentsTotal: Cents
  netWorth: NetWorth
  goals: GoalProgress[]
  budgets: BudgetStatus[]
  upcoming: UpcomingItem[]
  alerts: Alert[]
  /** Pendente em faturas abertas, fechadas e vencidas de todos os cartões. */
  invoicesOpenTotal: Cents
  /** Limite comprometido somado de todos os cartões. */
  cardDebtTotal: Cents
}

function compute(data: AppData, today: ISODate): Derived {
  const balances = accountBalances(data, today)
  let totalBalance = 0
  let bankBalance = 0
  for (const a of data.accounts) {
    const b = balances.get(a.id) ?? 0
    if (a.includeInTotal) totalBalance += b
    if (a.includeInTotal && (a.type === 'checking' || a.type === 'savings')) bankBalance += b
  }
  const cards = data.cards.map((c) => summarizeCard(c, data.cardEntries, data.invoicePayments, today))
  const expenses = expenseRecords(data)
  const incomes = incomeRecords(data)
  const investments = data.investments.map((i) =>
    summarizeInvestment(i, data.investmentMovements, data.investmentValuations, today),
  )
  const goals = data.goals.map((g) => goalProgress(g, data.goalContributions, balances, today))
  const budgets = budgetStatuses(data.budgets, data.categories, expenses, monthKey(today), today)
  const alerts = computeAlerts(data, { cards, budgets, goals }, today, data.settings.notifications)
  return {
    today,
    categoryById: new Map(data.categories.map((c) => [c.id, c])),
    accountById: new Map(data.accounts.map((a) => [a.id, a])),
    cardById: new Map(data.cards.map((c) => [c.id, c])),
    balances,
    totalBalance,
    bankBalance,
    cards,
    cardSummary: new Map(cards.map((c) => [c.card.id, c])),
    expenses,
    incomes,
    investments,
    investmentsTotal: investments.filter((i) => !i.investment.archived).reduce((s, i) => s + i.current, 0),
    netWorth: netWorthAt(data, today),
    goals,
    budgets,
    upcoming: upcomingItems(data, cards, today, 30),
    alerts,
    invoicesOpenTotal: cards.reduce((s, c) => s + c.openAmount, 0),
    cardDebtTotal: cards.reduce((s, c) => s + c.limitUsed, 0),
  }
}

const cache = new WeakMap<AppData, { today: ISODate; value: Derived }>()

/** Dados derivados memorizados por documento + data de hoje. */
export function derive(data: AppData, today: ISODate): Derived {
  const hit = cache.get(data)
  if (hit && hit.today === today) return hit.value
  const value = compute(data, today)
  cache.set(data, { today, value })
  return value
}

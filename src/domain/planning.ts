import { addMonthKey, daysInMonth, diffDays, keyParts, monthKey, parts, type ISODate, type MonthKey } from '@/lib/dates'
import type { Cents } from '@/lib/money'
import type { FlowRecord } from './ledger'
import type { Budget, Category, Goal, GoalContribution, ID } from './model'

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------

export type GoalStatus = 'achieved' | 'on_track' | 'behind' | 'overdue' | 'open'

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  achieved: 'Concluída',
  on_track: 'No ritmo',
  behind: 'Atrasada',
  overdue: 'Prazo encerrado',
  open: 'Sem prazo',
}

export interface GoalProgress {
  goal: Goal
  current: Cents
  pct: number
  remaining: Cents
  monthsLeft?: number
  monthlyNeeded?: Cents
  status: GoalStatus
  contributions: GoalContribution[]
}

export function goalProgress(
  goal: Goal,
  contributions: GoalContribution[],
  balances: Map<ID, Cents>,
  today: ISODate,
): GoalProgress {
  const own = contributions.filter((c) => c.goalId === goal.id).sort((a, b) => (a.date < b.date ? 1 : -1))
  const current =
    goal.tracking === 'account' && goal.accountId
      ? Math.max(0, balances.get(goal.accountId) ?? 0)
      : own.reduce((s, c) => s + c.amount, 0)
  const pct = goal.target > 0 ? current / goal.target : 0
  const remaining = Math.max(0, goal.target - current)
  let status: GoalStatus = 'open'
  let monthsLeft: number | undefined
  let monthlyNeeded: Cents | undefined
  if (current >= goal.target) status = 'achieved'
  else if (goal.deadline) {
    if (today > goal.deadline) status = 'overdue'
    else {
      monthsLeft = Math.max(1, Math.ceil(diffDays(today, goal.deadline) / 30.44))
      monthlyNeeded = Math.ceil(remaining / monthsLeft)
      const start = goal.createdAt.slice(0, 10)
      const totalSpan = Math.max(1, diffDays(start, goal.deadline))
      const elapsed = Math.min(1, Math.max(0, diffDays(start, today) / totalSpan))
      status = pct + 0.0001 >= elapsed ? 'on_track' : 'behind'
    }
  }
  return { goal, current, pct, remaining, monthsLeft, monthlyNeeded, status, contributions: own }
}

// ---------------------------------------------------------------------------
// Orçamentos
// ---------------------------------------------------------------------------

export type BudgetLevel = 'ok' | 'warning' | 'exceeded'

export interface BudgetStatus {
  budget: Budget
  category?: Category
  spent: Cents
  limit: Cents
  pct: number
  remaining: Cents
  projected: Cents
  level: BudgetLevel
}

/** Gastos considerados no orçamento: contas + cartões. */
export function budgetStatuses(
  budgets: Budget[],
  categories: Category[],
  expenses: FlowRecord[],
  month: MonthKey,
  today: ISODate,
): BudgetStatus[] {
  const inMonth = expenses.filter((r) => r.date.startsWith(month))
  const total = inMonth.reduce((s, r) => s + r.amount, 0)
  const byCat = new Map<ID, Cents>()
  for (const r of inMonth) if (r.categoryId) byCat.set(r.categoryId, (byCat.get(r.categoryId) ?? 0) + r.amount)
  const [y, m] = keyParts(month)
  const dim = daysInMonth(y, m)
  const isCurrent = monthKey(today) === month
  const elapsedDays = isCurrent ? parts(today)[2] : dim
  return budgets.map((budget) => {
    const spent = Math.max(0, budget.categoryId ? (byCat.get(budget.categoryId) ?? 0) : total)
    const pct = budget.amount > 0 ? spent / budget.amount : 0
    const projected = isCurrent && elapsedDays > 0 ? Math.round((spent / elapsedDays) * dim) : spent
    const level: BudgetLevel = pct >= 1 ? 'exceeded' : pct * 100 >= budget.alertPercent ? 'warning' : 'ok'
    return {
      budget,
      category: budget.categoryId ? categories.find((c) => c.id === budget.categoryId) : undefined,
      spent,
      limit: budget.amount,
      pct,
      remaining: budget.amount - spent,
      projected,
      level,
    }
  })
}

/** Média mensal de despesas (contas + cartões) nos últimos `months` meses fechados. */
export function averageMonthlyExpense(expenses: FlowRecord[], today: ISODate, months = 6): Cents {
  const current = monthKey(today)
  const from = addMonthKey(current, -months)
  let total = 0
  for (const r of expenses) {
    const k = monthKey(r.date)
    if (k >= from && k < current) total += r.amount
  }
  return Math.round(total / months)
}

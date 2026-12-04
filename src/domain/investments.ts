import type { ISODate } from '@/lib/dates'
import type { Cents } from '@/lib/money'
import type { ID, Investment, InvestmentMovement, InvestmentValuation } from './model'

/**
 * INVESTIMENTOS — sem cotações inventadas.
 * Valor atual = última avaliação informada pelo usuário (até a data)
 *              + aportes − resgates feitos DEPOIS dessa avaliação.
 * Sem avaliação, o valor atual é o líquido aplicado.
 * Valor investido (líquido) = aportes − resgates.
 * Lucro = valor atual − valor investido. Rentabilidade = lucro / valor investido.
 */
export function investmentValueAt(
  investmentId: ID,
  movements: InvestmentMovement[],
  valuations: InvestmentValuation[],
  date: ISODate,
): Cents {
  let last: InvestmentValuation | undefined
  for (const v of valuations) {
    if (v.investmentId !== investmentId || v.date > date) continue
    if (!last || v.date > last.date || (v.date === last.date && v.createdAt > last.createdAt)) last = v
  }
  const since = last?.date
  let value = last?.value ?? 0
  for (const m of movements) {
    if (m.investmentId !== investmentId || m.date > date) continue
    if (since && m.date <= since) continue
    value += m.type === 'contribution' ? m.amount : -m.amount
  }
  return Math.max(0, value)
}

export interface InvestmentSummary {
  investment: Investment
  contributions: Cents
  withdrawals: Cents
  invested: Cents
  current: Cents
  profit: Cents
  returnPct: number
  lastValuation?: InvestmentValuation
  movements: InvestmentMovement[]
  valuations: InvestmentValuation[]
}

export function summarizeInvestment(
  investment: Investment,
  movements: InvestmentMovement[],
  valuations: InvestmentValuation[],
  today: ISODate,
): InvestmentSummary {
  const mv = movements.filter((m) => m.investmentId === investment.id && m.date <= today)
  const vals = valuations.filter((v) => v.investmentId === investment.id).sort((a, b) => (a.date < b.date ? 1 : -1))
  let contributions = 0
  let withdrawals = 0
  for (const m of mv) {
    if (m.type === 'contribution') contributions += m.amount
    else withdrawals += m.amount
  }
  const invested = contributions - withdrawals
  const current = investmentValueAt(investment.id, movements, valuations, today)
  const profit = current - invested
  return {
    investment,
    contributions,
    withdrawals,
    invested,
    current,
    profit,
    returnPct: invested > 0 ? profit / invested : 0,
    lastValuation: vals.find((v) => v.date <= today),
    movements: [...mv].sort((a, b) => (a.date < b.date ? 1 : -1)),
    valuations: vals,
  }
}

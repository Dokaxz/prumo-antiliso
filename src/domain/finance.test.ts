import { describe, expect, it } from 'vitest'
import { advance, materializeRecurrings, monthlyEquivalent } from './recurring'
import { buildInvoices, closingDateOf, dueDateOf, invoiceKeyForDate, summarizeCard } from './invoices'
import { accountBalances, expenseRecords, incomeRecords, netWorthAt } from './ledger'
import { createEmptyData } from './defaults'
import { parseAppData, type AppData, type CardEntry, type CreditCard } from './model'
import { formatMoney, parseMoney, splitInstallments } from '@/lib/money'
import { addMonths, makeDate } from '@/lib/dates'
import { investmentValueAt } from './investments'
import { budgetStatuses } from './planning'
import { periodRange } from './periods'

const stamp = '2026-01-01T00:00:00.000Z'

function card(overrides: Partial<CreditCard> = {}): CreditCard {
  return parseAppData({
    cards: [{ id: 'c1', name: 'Cartão', limit: 500000, closingDay: 3, dueDay: 10, createdAt: stamp, ...overrides }],
  }).cards[0]
}

function entry(overrides: Partial<CardEntry>): CardEntry {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    cardId: 'c1',
    type: 'purchase',
    description: 'Compra',
    amount: 10000,
    date: '2026-11-02',
    categoryId: 'cat',
    installments: 1,
    tags: [],
    createdAt: stamp,
    ...overrides,
  }
}

function baseData(): AppData {
  const d = createEmptyData()
  d.accounts.push({ id: 'a1', name: 'Conta', institution: 'Banco', type: 'checking', initialBalance: 100000, color: '#2F6BFF', includeInTotal: true, archived: false, createdAt: stamp })
  d.accounts.push({ id: 'a2', name: 'Poupança', institution: 'Banco', type: 'savings', initialBalance: 0, color: '#1baf7a', includeInTotal: true, archived: false, createdAt: stamp })
  d.cards.push(card())
  return d
}

describe('dinheiro em centavos', () => {
  it('converte texto brasileiro para centavos', () => {
    expect(parseMoney('1.234,56')).toBe(123456)
    expect(parseMoney('R$ 12')).toBe(1200)
    expect(parseMoney('12,5')).toBe(1250)
    expect(parseMoney('1234.56')).toBe(123456)
    expect(parseMoney('1.234')).toBe(123400)
    expect(parseMoney('-30,10')).toBe(-3010)
    expect(parseMoney('0,105')).toBe(11)
    expect(parseMoney('abc')).toBeNull()
  })

  it('soma 0,1 + 0,2 sem erro de ponto flutuante', () => {
    expect(parseMoney('0,10')! + parseMoney('0,20')!).toBe(30)
  })

  it('divide parcelas sem perder centavos (resto na 1ª)', () => {
    expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333])
    expect(splitInstallments(99999, 12).reduce((a, b) => a + b, 0)).toBe(99999)
  })

  it('formata em reais', () => {
    expect(formatMoney(123456)).toBe('R$ 1.234,56')
  })
})

describe('datas', () => {
  it('limita o dia ao fim do mês', () => {
    expect(makeDate(2026, 2, 31)).toBe('2026-02-28')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(makeDate(2026, 13, 5)).toBe('2027-01-05')
  })
  it('períodos: trimestre e semestre', () => {
    const q = periodRange('quarter', '2026-11-18')
    expect(q.start).toBe('2026-10-01')
    expect(q.end).toBe('2026-12-31')
    const s = periodRange('semester', '2026-11-18', -1)
    expect(s.start).toBe('2026-01-01')
    expect(s.end).toBe('2026-06-30')
  })
})

describe('faturas de cartão', () => {
  it('compra antes do fechamento entra na fatura do mês; no dia do fechamento, na próxima', () => {
    const c = card({ closingDay: 3, dueDay: 10 })
    expect(invoiceKeyForDate(c, '2026-11-02')).toBe('2026-11')
    expect(invoiceKeyForDate(c, '2026-11-03')).toBe('2026-12')
    expect(closingDateOf(c, '2026-11')).toBe('2026-11-03')
    expect(dueDateOf(c, '2026-11')).toBe('2026-11-10')
  })

  it('fechamento no fim do mês com vencimento no mês seguinte', () => {
    const c = card({ closingDay: 28, dueDay: 5 })
    expect(invoiceKeyForDate(c, '2026-11-27')).toBe('2026-12')
    expect(invoiceKeyForDate(c, '2026-11-28')).toBe('2027-01')
    expect(closingDateOf(c, '2026-12')).toBe('2026-11-28')
  })

  it('fechamento dia 31 em fevereiro', () => {
    const c = card({ closingDay: 31, dueDay: 10 })
    expect(closingDateOf(c, '2026-03')).toBe('2026-02-28')
    expect(invoiceKeyForDate(c, '2026-02-27')).toBe('2026-03')
    expect(invoiceKeyForDate(c, '2026-02-28')).toBe('2026-04')
  })

  it('distribui parcelas nas faturas seguintes', () => {
    const c = card()
    const invs = buildInvoices(c, [entry({ amount: 30000, installments: 3 })], [], '2026-11-01')
    expect(invs.map((i) => [i.key, i.total])).toEqual([
      ['2026-11', 10000],
      ['2026-12', 10000],
      ['2027-01', 10000],
    ])
  })

  it('limite considera parcelas futuras e é liberado pelo pagamento', () => {
    const c = card()
    const entries = [entry({ amount: 30000, installments: 3 }), entry({ amount: 5000, date: '2026-11-05' })]
    let s = summarizeCard(c, entries, [], '2026-11-06')
    expect(s.limitUsed).toBe(35000)
    expect(s.limitAvailable).toBe(500000 - 35000)
    expect(s.current.key).toBe('2026-12')
    const payments = [{ id: 'p1', cardId: 'c1', invoiceKey: '2026-11', amount: 10000, date: '2026-11-08', accountId: 'a1', createdAt: stamp }]
    s = summarizeCard(c, entries, payments, '2026-11-08')
    expect(s.limitUsed).toBe(25000)
    expect(s.invoices.find((i) => i.key === '2026-11')!.status).toBe('paid')
  })

  it('status de fatura: aberta, fechada, vencida', () => {
    const c = card()
    const entries = [entry({ amount: 10000, date: '2026-10-20' })]
    const at = (today: string) => buildInvoices(c, entries, [], today).find((i) => i.key === '2026-11')!.status
    expect(at('2026-10-25')).toBe('open')
    expect(at('2026-11-05')).toBe('closed')
    expect(at('2026-11-11')).toBe('overdue')
    expect(at('2026-09-01')).toBe('future')
  })

  it('estorno reduz a fatura e ajuste a crédito também', () => {
    const c = card()
    const entries = [
      entry({ amount: 20000 }),
      entry({ type: 'refund', amount: 5000 }),
      entry({ type: 'adjustment', adjustment: 'credit', amount: 1000 }),
      entry({ type: 'adjustment', adjustment: 'debit', amount: 300 }),
    ]
    const inv = buildInvoices(c, entries, [], '2026-11-01').find((i) => i.key === '2026-11')!
    expect(inv.total).toBe(20000 - 5000 - 1000 + 300)
  })
})

describe('livro-caixa', () => {
  it('pagar fatura debita a conta mas NÃO cria despesa duplicada', () => {
    const d = baseData()
    d.cardEntries.push(entry({ amount: 20000, date: '2026-10-20' }))
    d.invoicePayments.push({ id: 'p', cardId: 'c1', invoiceKey: '2026-11', amount: 20000, date: '2026-11-09', accountId: 'a1', createdAt: stamp })
    const expenses = expenseRecords(d)
    expect(expenses.reduce((s, r) => s + r.amount, 0)).toBe(20000)
    expect(accountBalances(d, '2026-11-18').get('a1')).toBe(100000 - 20000)
    expect(netWorthAt(d, '2026-11-18').total).toBe(80000)
  })

  it('transferência entre contas não é receita nem despesa', () => {
    const d = baseData()
    d.transfers.push({ id: 't', fromAccountId: 'a1', toAccountId: 'a2', amount: 30000, date: '2026-11-01', description: 'Guardar', createdAt: stamp })
    const b = accountBalances(d, '2026-11-18')
    expect(b.get('a1')).toBe(70000)
    expect(b.get('a2')).toBe(30000)
    expect(expenseRecords(d)).toHaveLength(0)
    expect(incomeRecords(d)).toHaveLength(0)
  })

  it('parcelas são reconhecidas mês a mês como despesa', () => {
    const d = baseData()
    d.cardEntries.push(entry({ amount: 30000, installments: 3, date: '2026-11-20' }))
    const recs = expenseRecords(d)
    expect(recs.map((r) => [r.date, r.amount])).toEqual([
      ['2026-11-20', 10000],
      ['2026-12-20', 10000],
      ['2027-01-20', 10000],
    ])
  })

  it('dados antigos com VR/VA abrem sem os benefícios e sem perder o resto', () => {
    const old = {
      accounts: [{ id: 'a1', name: 'Conta', initialBalance: 100000, createdAt: stamp }],
      categories: [
        { id: 'food', name: 'Alimentação', kind: 'expense', createdAt: stamp },
        { id: 'rest', name: 'Restaurante', kind: 'benefit', createdAt: stamp },
      ],
      budgets: [
        { id: 'b1', categoryId: 'rest', amount: 1000, createdAt: stamp },
        { id: 'b2', categoryId: 'food', amount: 2000, createdAt: stamp },
      ],
      benefits: [{ id: 'b', name: 'VR', type: 'VR', initialBalance: 50000, createdAt: stamp }],
      benefitEntries: [{ id: 'be', benefitId: 'b', type: 'expense', amount: 2500, date: '2026-11-10', merchant: 'Restaurante', createdAt: stamp }],
      settings: { dashboard: [{ id: 'benefits', visible: true }, { id: 'overview', visible: false }], notifications: { benefits: true } },
    }
    const d = parseAppData(old)
    expect(d.categories.map((c) => c.id)).toEqual(['food'])
    expect(d.budgets.map((b) => b.id)).toEqual(['b2'])
    expect('benefits' in d).toBe(false)
    expect('benefitEntries' in d).toBe(false)
    expect(d.settings.dashboard.some((w) => (w.id as string) === 'benefits')).toBe(false)
    expect(d.settings.dashboard.find((w) => w.id === 'overview')?.visible).toBe(false)
    expect(accountBalances(d, '2026-11-18').get('a1')).toBe(100000)
    const budgets = budgetStatuses(d.budgets, d.categories, expenseRecords(d), '2026-11', '2026-11-18')
    expect(budgets[0].spent).toBe(0)
  })

  it('investimento: valor atual = última avaliação + aportes posteriores', () => {
    const mv = [
      { id: 'm1', investmentId: 'i', type: 'contribution' as const, amount: 100000, date: '2026-01-10', createdAt: stamp },
      { id: 'm2', investmentId: 'i', type: 'contribution' as const, amount: 50000, date: '2026-06-10', createdAt: stamp },
    ]
    const vals = [{ id: 'v', investmentId: 'i', value: 110000, date: '2026-05-31', createdAt: stamp }]
    expect(investmentValueAt('i', mv, vals, '2026-11-18')).toBe(160000)
    expect(investmentValueAt('i', mv, vals, '2026-03-01')).toBe(100000)
  })
})

describe('recorrências', () => {
  it('mensal ancorada no dia 31', () => {
    expect(advance('2026-01-31', 'monthly', 31)).toBe('2026-02-28')
    expect(advance('2026-02-28', 'monthly', 31)).toBe('2026-03-31')
    expect(monthlyEquivalent(1200, 'yearly')).toBe(100)
  })

  it('lança automaticamente ocorrências vencidas e avança a próxima data', () => {
    const d = baseData()
    d.recurrings.push(
      parseAppData({
        recurrings: [
          { id: 'r', name: 'Streaming', kind: 'subscription', amount: 3990, frequency: 'monthly', startDate: '2026-09-15', nextDate: '2026-09-15', source: { kind: 'card', cardId: 'c1' }, categoryId: 'cat', createdAt: stamp },
        ],
      }).recurrings[0],
    )
    const m = materializeRecurrings(d, '2026-11-18')
    expect(m.cardEntries.map((e) => e.date)).toEqual(['2026-09-15', '2026-10-15', '2026-11-15'])
    expect(m.recurrings[0].nextDate).toBe('2026-12-15')
  })
})

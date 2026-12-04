import { addMonths, type ISODate } from '@/lib/dates'
import { splitInstallments, type Cents } from '@/lib/money'
import { cardDebtAt, entrySign } from './invoices'
import type { AppData, CollectionKey, ID, PaymentMethod } from './model'
import { investmentValueAt } from './investments'

/**
 * LIVRO-CAIXA
 *
 * Saldo de conta = saldo inicial
 *   + receitas pagas − despesas pagas (até a data)
 *   + transferências recebidas − transferências enviadas
 *   − pagamentos de fatura feitos pela conta
 *   − aportes em investimentos debitados da conta + resgates creditados na conta.
 *
 * Transferências, pagamentos de fatura e aportes NÃO são receitas nem despesas.
 */
export function accountBalances(data: AppData, asOf: ISODate): Map<ID, Cents> {
  const map = new Map<ID, Cents>()
  for (const a of data.accounts) map.set(a.id, a.initialBalance)
  const add = (id: ID | undefined, v: Cents) => {
    if (id && map.has(id)) map.set(id, map.get(id)! + v)
  }
  for (const t of data.transactions) {
    if (t.status !== 'paid' || t.date > asOf) continue
    add(t.accountId, t.type === 'income' ? t.amount : -t.amount)
  }
  for (const t of data.transfers) {
    if (t.date > asOf) continue
    add(t.fromAccountId, -t.amount)
    add(t.toAccountId, t.amount)
  }
  for (const p of data.invoicePayments) if (p.date <= asOf) add(p.accountId, -p.amount)
  for (const m of data.investmentMovements) {
    if (!m.accountId || m.date > asOf) continue
    add(m.accountId, m.type === 'contribution' ? -m.amount : m.amount)
  }
  return map
}

// ---------------------------------------------------------------------------
// Registros de fluxo (base de relatórios, orçamentos e gráficos)
// ---------------------------------------------------------------------------

export type FlowSource = 'account' | 'card'

export interface FlowRecord {
  key: string
  ref: { collection: CollectionKey; id: ID }
  date: ISODate
  /** Despesa: positivo = gasto, negativo = estorno/crédito. Receita: sempre positivo. */
  amount: Cents
  categoryId?: ID
  source: FlowSource
  accountId?: ID
  cardId?: ID
  description: string
  installment?: number
  installments?: number
}

/**
 * Despesas reconhecidas por data:
 *  - conta: despesas pagas na data do pagamento;
 *  - cartão: cada parcela na data da compra + (i) meses; estornos/ajustes a favor negativos.
 */
export function expenseRecords(data: AppData): FlowRecord[] {
  const out: FlowRecord[] = []
  for (const t of data.transactions) {
    if (t.type !== 'expense' || t.status !== 'paid') continue
    out.push({
      key: `transactions:${t.id}`,
      ref: { collection: 'transactions', id: t.id },
      date: t.date,
      amount: t.amount,
      categoryId: t.categoryId,
      source: 'account',
      accountId: t.accountId,
      description: t.description,
    })
  }
  for (const e of data.cardEntries) {
    if (e.type === 'purchase') {
      const n = Math.max(1, e.installments)
      splitInstallments(e.amount, n).forEach((amount, i) => {
        out.push({
          key: `cardEntries:${e.id}:${i + 1}`,
          ref: { collection: 'cardEntries', id: e.id },
          date: i === 0 ? e.date : addMonths(e.date, i),
          amount,
          categoryId: e.categoryId,
          source: 'card',
          cardId: e.cardId,
          description: e.description,
          installment: i + 1,
          installments: n,
        })
      })
    } else {
      out.push({
        key: `cardEntries:${e.id}`,
        ref: { collection: 'cardEntries', id: e.id },
        date: e.date,
        amount: entrySign(e) * e.amount,
        categoryId: e.categoryId,
        source: 'card',
        cardId: e.cardId,
        description: e.description,
      })
    }
  }
  return out
}

export function incomeRecords(data: AppData): FlowRecord[] {
  const out: FlowRecord[] = []
  for (const t of data.transactions) {
    if (t.type !== 'income' || t.status !== 'paid') continue
    out.push({
      key: `transactions:${t.id}`,
      ref: { collection: 'transactions', id: t.id },
      date: t.date,
      amount: t.amount,
      categoryId: t.categoryId,
      source: 'account',
      accountId: t.accountId,
      description: t.description,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Movimentações (lista unificada)
// ---------------------------------------------------------------------------

export type MovementKind =
  | 'income'
  | 'expense'
  | 'transfer'
  | 'card'
  | 'invoice_payment'
  | 'investment'

export interface Movement {
  key: string
  ref: { collection: CollectionKey; id: ID }
  kind: MovementKind
  subtype?: string
  date: ISODate
  description: string
  amount: Cents
  /** Efeito no dinheiro: +1 entrada, −1 saída, 0 neutro (transferência entre contas). */
  sign: 1 | -1 | 0
  categoryId?: ID
  accountId?: ID
  toAccountId?: ID
  cardId?: ID
  investmentId?: ID
  status: 'paid' | 'pending'
  tags: string[]
  installments?: number
  paymentMethod?: PaymentMethod
  attachments: number
  notes?: string
  recurringId?: ID
}

export function buildMovements(data: AppData): Movement[] {
  const out: Movement[] = []
  for (const t of data.transactions) {
    out.push({
      key: `transactions:${t.id}`,
      ref: { collection: 'transactions', id: t.id },
      kind: t.type,
      date: t.date,
      description: t.description,
      amount: t.amount,
      sign: t.type === 'income' ? 1 : -1,
      categoryId: t.categoryId,
      accountId: t.accountId,
      status: t.status,
      tags: t.tags,
      paymentMethod: t.paymentMethod,
      attachments: t.attachments.length,
      notes: t.notes,
      recurringId: t.recurringId,
    })
  }
  for (const t of data.transfers) {
    out.push({
      key: `transfers:${t.id}`,
      ref: { collection: 'transfers', id: t.id },
      kind: 'transfer',
      date: t.date,
      description: t.description || 'Transferência',
      amount: t.amount,
      sign: 0,
      accountId: t.fromAccountId,
      toAccountId: t.toAccountId,
      status: 'paid',
      tags: [],
      attachments: 0,
      notes: t.notes,
    })
  }
  for (const e of data.cardEntries) {
    out.push({
      key: `cardEntries:${e.id}`,
      ref: { collection: 'cardEntries', id: e.id },
      kind: 'card',
      subtype: e.type,
      date: e.date,
      description: e.description,
      amount: e.amount,
      sign: entrySign(e) === 1 ? -1 : 1,
      categoryId: e.categoryId,
      cardId: e.cardId,
      status: 'paid',
      tags: e.tags,
      installments: e.type === 'purchase' ? e.installments : undefined,
      attachments: 0,
      notes: e.notes,
      recurringId: e.recurringId,
    })
  }
  for (const p of data.invoicePayments) {
    out.push({
      key: `invoicePayments:${p.id}`,
      ref: { collection: 'invoicePayments', id: p.id },
      kind: 'invoice_payment',
      date: p.date,
      description: 'Pagamento de fatura',
      amount: p.amount,
      sign: 0,
      accountId: p.accountId,
      cardId: p.cardId,
      subtype: p.invoiceKey,
      status: 'paid',
      tags: [],
      attachments: 0,
      notes: p.notes,
    })
  }
  for (const m of data.investmentMovements) {
    const inv = data.investments.find((i) => i.id === m.investmentId)
    out.push({
      key: `investmentMovements:${m.id}`,
      ref: { collection: 'investmentMovements', id: m.id },
      kind: 'investment',
      subtype: m.type,
      date: m.date,
      description: `${m.type === 'contribution' ? 'Aporte' : 'Resgate'} · ${inv?.name ?? 'Investimento'}`,
      amount: m.amount,
      sign: 0,
      accountId: m.accountId,
      investmentId: m.investmentId,
      status: 'paid',
      tags: [],
      attachments: 0,
      notes: m.notes,
    })
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

// ---------------------------------------------------------------------------
// Patrimônio
// ---------------------------------------------------------------------------

export interface NetWorth {
  accounts: Cents
  investments: Cents
  cardDebt: Cents
  total: Cents
}

/** Patrimônio líquido = contas (incluídas no total) + investimentos − dívida de cartões. */
export function netWorthAt(data: AppData, date: ISODate): NetWorth {
  const balances = accountBalances(data, date)
  let accounts = 0
  for (const a of data.accounts) if (a.includeInTotal) accounts += balances.get(a.id) ?? 0
  let investments = 0
  for (const inv of data.investments) investments += investmentValueAt(inv.id, data.investmentMovements, data.investmentValuations, date)
  let cardDebt = 0
  for (const c of data.cards) cardDebt += cardDebtAt(c, data.cardEntries, data.invoicePayments, date)
  return { accounts, investments, cardDebt, total: accounts + investments - cardDebt }
}

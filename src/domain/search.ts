import { formatDate, formatMonth } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { normalize } from '@/lib/utils'
import type { Derived } from './derive'
import { CARD_BRAND_LABEL, FREQUENCY_LABEL, INVESTMENT_TYPE_LABEL } from './labels'
import type { AppData } from './model'

export type SearchKind =
  | 'page'
  | 'transaction'
  | 'card_entry'
  | 'transfer'
  | 'card'
  | 'invoice'
  | 'account'
  | 'recurring'
  | 'category'
  | 'goal'
  | 'investment'

export const SEARCH_GROUP_LABEL: Record<SearchKind, string> = {
  page: 'Páginas',
  transaction: 'Receitas e despesas',
  card_entry: 'Compras no cartão',
  transfer: 'Transferências',
  card: 'Cartões',
  invoice: 'Faturas',
  account: 'Contas',
  recurring: 'Assinaturas e recorrentes',
  category: 'Categorias',
  goal: 'Metas',
  investment: 'Investimentos',
}

const ORDER: SearchKind[] = [
  'page',
  'transaction',
  'card_entry',
  'invoice',
  'card',
  'account',
  'recurring',
  'transfer',
  'category',
  'goal',
  'investment',
]

export interface SearchResult {
  key: string
  kind: SearchKind
  title: string
  subtitle: string
  link: string
  amount?: number
  sign?: 1 | -1 | 0
  date?: string
  score: number
}

export const PAGES: Array<{ title: string; link: string; keywords: string }> = [
  { title: 'Início', link: '/', keywords: 'dashboard painel visão geral resumo inicio' },
  { title: 'Movimentações', link: '/movimentacoes', keywords: 'receitas despesas lançamentos extrato transações' },
  { title: 'Contas', link: '/contas', keywords: 'bancos carteiras saldo dinheiro' },
  { title: 'Cartões de crédito', link: '/cartoes', keywords: 'cartão fatura limite parcelas wallet' },
  { title: 'Assinaturas e recorrentes', link: '/recorrentes', keywords: 'assinaturas contas fixas recorrência salário' },
  { title: 'Metas e orçamentos', link: '/planejamento', keywords: 'planejamento metas orçamento limite reserva' },
  { title: 'Investimentos', link: '/investimentos', keywords: 'patrimônio tesouro cdb ações fii cripto' },
  { title: 'Relatórios', link: '/relatorios', keywords: 'relatórios estatísticas gráficos exportar csv excel pdf' },
  { title: 'Calendário', link: '/calendario', keywords: 'calendário vencimentos datas agenda' },
  { title: 'Importar extrato do banco', link: '/importar', keywords: 'importar extrato banco ofx csv fatura arquivo conectar' },
  { title: 'Configurações', link: '/configuracoes', keywords: 'configurações preferências tema cores backup exportação' },
]

function scoreOf(tokens: string[], title: string, hay: string): number {
  for (const t of tokens) if (!hay.includes(t)) return 0
  const nt = normalize(title)
  let s = 1
  if (nt.startsWith(tokens[0])) s += 3
  else if (nt.includes(tokens[0])) s += 2
  return s
}

export function searchAll(data: AppData, derived: Derived, query: string, perGroup = 6): SearchResult[] {
  const tokens = normalize(query).split(/\s+/).filter(Boolean)
  if (!tokens.length) return []
  const results: SearchResult[] = []
  const cat = (id?: string) => (id ? derived.categoryById.get(id)?.name ?? '' : '')
  const push = (r: Omit<SearchResult, 'score'>, hayParts: Array<string | undefined>) => {
    const hay = normalize(hayParts.filter(Boolean).join(' '))
    const score = scoreOf(tokens, r.title, hay)
    if (score > 0) results.push({ ...r, score })
  }

  for (const p of PAGES) push({ key: `page:${p.link}`, kind: 'page', title: p.title, subtitle: 'Ir para a página', link: p.link }, [p.title, p.keywords])

  for (const t of data.transactions) {
    const acc = derived.accountById.get(t.accountId)
    push(
      {
        key: `tx:${t.id}`,
        kind: 'transaction',
        title: t.description,
        subtitle: `${t.type === 'income' ? 'Receita' : 'Despesa'} · ${cat(t.categoryId)} · ${acc?.name ?? ''} · ${formatDate(t.date)}`,
        link: `/movimentacoes?id=${t.id}`,
        amount: t.amount,
        sign: t.type === 'income' ? 1 : -1,
        date: t.date,
      },
      [t.description, t.notes, t.tags.join(' '), cat(t.categoryId), acc?.name, t.type === 'income' ? 'receita' : 'despesa', formatMoney(t.amount), formatDate(t.date)],
    )
  }
  for (const e of data.cardEntries) {
    const card = derived.cardById.get(e.cardId)
    const kindLabel = e.type === 'refund' ? 'Estorno' : e.type === 'adjustment' ? 'Ajuste' : e.installments > 1 ? `Compra ${e.installments}x` : 'Compra'
    push(
      {
        key: `ce:${e.id}`,
        kind: 'card_entry',
        title: e.description,
        subtitle: `${kindLabel} · ${card?.nickname || card?.name || 'Cartão'} · ${formatDate(e.date)}`,
        link: `/cartoes/${e.cardId}?compra=${e.id}`,
        amount: e.amount,
        sign: e.type === 'refund' ? 1 : -1,
        date: e.date,
      },
      [e.description, e.notes, e.tags.join(' '), cat(e.categoryId), card?.name, card?.nickname, kindLabel, 'compra cartão', formatMoney(e.amount), formatDate(e.date)],
    )
  }
  for (const t of data.transfers) {
    const from = derived.accountById.get(t.fromAccountId)?.name ?? ''
    const to = derived.accountById.get(t.toAccountId)?.name ?? ''
    push(
      {
        key: `tr:${t.id}`,
        kind: 'transfer',
        title: t.description || 'Transferência',
        subtitle: `${from} → ${to} · ${formatDate(t.date)}`,
        link: `/movimentacoes?id=${t.id}`,
        amount: t.amount,
        sign: 0,
        date: t.date,
      },
      [t.description, t.notes, from, to, 'transferência', formatMoney(t.amount)],
    )
  }
  for (const cs of derived.cards) {
    const c = cs.card
    push(
      {
        key: `card:${c.id}`,
        kind: 'card',
        title: c.nickname || c.name,
        subtitle: `${c.issuer} · ${CARD_BRAND_LABEL[c.brand]}${c.last4 ? ` •••• ${c.last4}` : ''}`,
        link: `/cartoes/${c.id}`,
      },
      [c.name, c.nickname, c.issuer, CARD_BRAND_LABEL[c.brand], c.last4, 'cartão crédito'],
    )
    for (const inv of cs.invoices) {
      if (!inv.items.length && !inv.payments.length) continue
      push(
        {
          key: `inv:${c.id}:${inv.key}`,
          kind: 'invoice',
          title: `Fatura ${c.nickname || c.name} · ${formatMonth(inv.key, 'title')}`,
          subtitle: `Vence ${formatDate(inv.dueDate)} · ${inv.pending > 0 ? `${formatMoney(inv.pending)} pendente` : 'paga'}`,
          link: `/cartoes/${c.id}?fatura=${inv.key}`,
          amount: inv.total,
          sign: -1,
          date: inv.dueDate,
        },
        ['fatura', c.name, c.nickname, formatMonth(inv.key, 'long'), formatMoney(inv.total)],
      )
    }
  }
  for (const a of data.accounts) {
    push(
      { key: `acc:${a.id}`, kind: 'account', title: a.name, subtitle: `${a.institution || 'Conta'} · saldo ${formatMoney(derived.balances.get(a.id) ?? 0)}`, link: `/contas?id=${a.id}` },
      [a.name, a.institution, a.notes, 'conta'],
    )
  }
  for (const r of data.recurrings) {
    push(
      { key: `rec:${r.id}`, kind: 'recurring', title: r.name, subtitle: `${FREQUENCY_LABEL[r.frequency]} · próxima ${formatDate(r.nextDate)}`, link: `/recorrentes?id=${r.id}`, amount: r.amount, sign: r.kind === 'income' ? 1 : -1 },
      [r.name, r.notes, cat(r.categoryId), 'assinatura recorrente', formatMoney(r.amount)],
    )
  }
  for (const c of data.categories) {
    push(
      { key: `cat:${c.id}`, kind: 'category', title: c.name, subtitle: c.kind === 'income' ? 'Categoria de receita' : 'Categoria de despesa', link: `/movimentacoes?categoria=${c.id}` },
      [c.name, 'categoria'],
    )
  }
  for (const g of data.goals) {
    push({ key: `goal:${g.id}`, kind: 'goal', title: g.name, subtitle: `Meta de ${formatMoney(g.target)}`, link: '/planejamento' }, [g.name, g.notes, 'meta objetivo'])
  }
  for (const i of data.investments) {
    push(
      { key: `invst:${i.id}`, kind: 'investment', title: i.name, subtitle: `${INVESTMENT_TYPE_LABEL[i.type]}${i.institution ? ` · ${i.institution}` : ''}`, link: `/investimentos?id=${i.id}` },
      [i.name, i.ticker, i.institution, INVESTMENT_TYPE_LABEL[i.type], 'investimento'],
    )
  }

  const grouped = new Map<SearchKind, SearchResult[]>()
  for (const r of results) {
    const arr = grouped.get(r.kind) ?? []
    arr.push(r)
    grouped.set(r.kind, arr)
  }
  const out: SearchResult[] = []
  for (const k of ORDER) {
    const arr = grouped.get(k)
    if (!arr) continue
    arr.sort((a, b) => b.score - a.score || (b.date ?? '').localeCompare(a.date ?? ''))
    out.push(...arr.slice(0, perGroup))
  }
  return out
}

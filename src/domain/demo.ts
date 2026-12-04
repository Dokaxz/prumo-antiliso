import { addDays, addMonthKey, addMonths, makeDate, monthKey, parts, weekday, type ISODate } from '@/lib/dates'
import { uid } from '@/lib/utils'
import { CARD_PRESETS, createEmptyData } from './defaults'
import { buildInvoices } from './invoices'
import type {
  Account,
  AppData,
  CardAppearance,
  CardEntry,
  CreditCard,
  Recurring,
  RecurringSource,
  Transaction,
} from './model'
import { materializeRecurrings } from './recurring'

/**
 * DADOS DE DEMONSTRAÇÃO — fictícios e sinalizados (meta.demo = true).
 * O app exibe uma faixa permanente enquanto estes dados estiverem carregados
 * e oferece apagá-los com um clique. Gerados de forma determinística.
 */
function prng(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildDemoData(today: ISODate): AppData {
  const d = createEmptyData()
  const rnd = prng(20261118)
  const between = (min: number, max: number) => Math.round(min + rnd() * (max - min))
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]
  const start = addMonths(today, -6)
  const created = `${start}T09:00:00.000Z`
  const cat = (name: string) => d.categories.find((c) => c.name === name)!.id

  const account = (name: string, institution: string, type: Account['type'], initialBalance: number, color: string): Account => {
    const a: Account = { id: uid(), name, institution, type, initialBalance, color, includeInTotal: true, archived: false, createdAt: created }
    d.accounts.push(a)
    return a
  }
  const checking = account('Conta corrente', 'Banco Horizonte', 'checking', 420000, '#2F6BFF')
  const savings = account('Poupança', 'Banco Horizonte', 'savings', 900000, '#1baf7a')
  account('Carteira digital', 'Carteira Pague', 'wallet', 18000, '#7C6CF0')
  const cash = account('Dinheiro', 'Em espécie', 'cash', 15000, '#eda100')

  const card = (name: string, nickname: string, issuer: string, brand: CreditCard['brand'], limit: number, closingDay: number, dueDay: number, last4: string, appearance: CardAppearance): CreditCard => {
    const c: CreditCard = { id: uid(), name, nickname, issuer, brand, limit, closingDay, dueDay, last4, status: 'active', appearance, paymentAccountId: checking.id, createdAt: created }
    d.cards.push(c)
    return c
  }
  const blue = card('Platinum', 'Preto', 'Banco Horizonte', 'visa', 850000, 3, 10, '4821', CARD_PRESETS[0].appearance)
  const graphite = card('Black', 'Branco', 'Banco Atlântico', 'mastercard', 1500000, 25, 5, '9034', CARD_PRESETS[1].appearance)

  const rec = (name: string, kind: Recurring['kind'], amount: number, day: number, source: RecurringSource, category: string, color: string, icon: string) => {
    const [y, m] = parts(start)
    const first = makeDate(y, m, day)
    const startDate = first < start ? addMonths(first, 1, day) : first
    d.recurrings.push({
      id: uid(), name, kind, amount, frequency: 'monthly', startDate, nextDate: startDate, source, categoryId: cat(category),
      autoPost: true, alertDays: 3, active: true, color, icon, createdAt: created,
      paymentMethod: source.kind === 'account' ? (kind === 'income' ? 'transfer' : 'auto_debit') : undefined,
    })
  }
  rec('Salário', 'income', 620000, 5, { kind: 'account', accountId: checking.id }, 'Salário', '#1baf7a', 'briefcase')
  rec('Aluguel', 'bill', 180000, 10, { kind: 'account', accountId: checking.id }, 'Moradia', '#6250d6', 'house')
  rec('Internet fibra', 'bill', 9990, 12, { kind: 'account', accountId: checking.id }, 'Moradia', '#3aa0c8', 'wifi')
  rec('Academia', 'subscription', 8990, 6, { kind: 'account', accountId: checking.id }, 'Saúde', '#0ca30c', 'dumbbell')
  rec('Streaming de vídeo', 'subscription', 3990, 14, { kind: 'card', cardId: blue.id }, 'Assinaturas', '#e34948', 'tv')
  rec('Streaming de música', 'subscription', 2190, 18, { kind: 'card', cardId: blue.id }, 'Assinaturas', '#1baf7a', 'music')
  rec('Plano de celular', 'bill', 4990, 15, { kind: 'card', cardId: graphite.id }, 'Tecnologia', '#7C6CF0', 'smartphone')
  rec('Armazenamento na nuvem', 'subscription', 990, 22, { kind: 'card', cardId: graphite.id }, 'Tecnologia', '#2a78d6', 'cloud')

  const tx = (type: Transaction['type'], description: string, amount: number, date: ISODate, category: string, accountId = checking.id, paymentMethod: Transaction['paymentMethod'] = 'pix', status: Transaction['status'] = 'paid', tags: string[] = []) => {
    d.transactions.push({ id: uid(), type, description, amount, date, categoryId: cat(category), accountId, paymentMethod, status, tags, attachments: [], createdAt: `${date}T12:00:00.000Z` })
  }
  const ce = (cardId: string, description: string, amount: number, date: ISODate, category: string, installments = 1, type: CardEntry['type'] = 'purchase', tags: string[] = []) => {
    d.cardEntries.push({ id: uid(), cardId, type, description, amount, date, categoryId: cat(category), installments, tags, createdAt: `${date}T12:00:00.000Z` })
  }

  // gastos do dia a dia
  const markets = ['Supermercado Bom Preço', 'Mercado da Esquina', 'Atacado Central', 'Hortifruti Verde']
  const foods = ['Restaurante Sabor da Casa', 'Pizzaria Forno a Lenha', 'Hamburgueria do Centro', 'Café Grão', 'Sushi Bar']
  const transport = ['Combustível', 'App de transporte', 'Estacionamento', 'Recarga do cartão de ônibus']
  const fun = ['Cinema', 'Show', 'Livraria', 'Parque', 'Jogo digital']
  for (let date = start; date <= today; date = addDays(date, 1)) {
    const wd = weekday(date)
    if (rnd() < 0.18) ce(rnd() < 0.6 ? graphite.id : blue.id, pick(markets), between(6000, 32000), date, 'Mercado')
    if (wd >= 5 || wd === 0 ? rnd() < 0.45 : rnd() < 0.12) ce(blue.id, pick(foods), between(3500, 14000), date, 'Alimentação')
    if (rnd() < 0.14) {
      if (rnd() < 0.5) tx('expense', pick(transport), between(2500, 18000), date, 'Transporte', checking.id, 'debit')
      else ce(graphite.id, pick(transport), between(2000, 25000), date, 'Transporte')
    }
    if (wd === 6 && rnd() < 0.35) ce(blue.id, pick(fun), between(3000, 16000), date, 'Lazer')
    if (rnd() < 0.03) tx('expense', 'Farmácia', between(2500, 12000), date, 'Saúde', cash.id, 'cash')
  }

  // compras parceladas e eventos
  ce(graphite.id, 'Notebook', 480000, addDays(addMonths(today, -3), 2), 'Tecnologia', 10)
  ce(blue.id, 'Geladeira', 320000, addMonths(today, -5), 'Compras', 8)
  ce(blue.id, 'Tênis de corrida', 59990, addDays(addMonths(today, -1), -4), 'Compras', 3)
  ce(graphite.id, 'Passagens aéreas', 186000, addDays(today, -9), 'Lazer', 6, 'purchase', ['viagem'])
  const shirt = addDays(today, -20)
  ce(blue.id, 'Camisa (loja online)', 18990, shirt, 'Compras')
  ce(blue.id, 'Estorno · camisa devolvida', 18990, addDays(shirt, 6), 'Compras', 1, 'refund')
  ce(graphite.id, 'IOF compra internacional', 1240, addDays(today, -12), 'Tarifas e encargos', 1, 'adjustment')
  d.cardEntries[d.cardEntries.length - 1].adjustment = 'debit'

  // receitas e transferências
  for (let i = 5; i >= 0; i--) {
    const k = addMonthKey(monthKey(today), -i)
    const [y, m] = k.split('-').map(Number)
    if (i % 2 === 1) tx('income', 'Projeto freelance', between(60000, 140000), makeDate(y, m, 20), 'Freelance', checking.id, 'pix')
    const t = makeDate(y, m, 7)
    if (t <= today && t >= start) d.transfers.push({ id: uid(), fromAccountId: checking.id, toAccountId: savings.id, amount: 50000, date: t, description: 'Guardar na poupança', createdAt: `${t}T12:00:00.000Z` })
  }
  tx('income', 'Rendimento da poupança', 4780, addDays(today, -17), 'Rendimentos', savings.id, 'transfer')
  tx('income', 'Reembolso de despesas', 21450, addDays(today, -6), 'Reembolsos', checking.id, 'pix')
  tx('expense', 'Conta de luz', 18740, addDays(today, 4), 'Moradia', checking.id, 'boleto', 'pending')
  tx('expense', 'IPVA (parcela)', 41200, addDays(today, 9), 'Transporte', checking.id, 'boleto', 'pending')
  tx('expense', 'Curso online', 29700, addDays(today, -25), 'Educação', checking.id, 'pix', 'paid', ['estudos'])

  // recorrências (histórico gerado pelas mesmas regras do app)
  const mat = materializeRecurrings(d, today)
  d.transactions.push(...mat.transactions)
  d.cardEntries.push(...mat.cardEntries)
  d.recurrings = d.recurrings.map((r) => mat.recurrings.find((x) => x.id === r.id) ?? r)

  // paga as faturas já vencidas (na véspera do vencimento) pela conta corrente
  for (const c of d.cards) {
    for (const inv of buildInvoices(c, d.cardEntries, [], today)) {
      if (inv.dueDate >= today || inv.total <= 0) continue
      const date = addDays(inv.dueDate, -1)
      d.invoicePayments.push({ id: uid(), cardId: c.id, invoiceKey: inv.key, amount: inv.total, date, accountId: checking.id, createdAt: `${date}T12:00:00.000Z` })
    }
  }

  // planejamento
  d.budgets.push(
    { id: uid(), categoryId: null, amount: 650000, alertPercent: 85, createdAt: created },
    { id: uid(), categoryId: cat('Alimentação'), amount: 90000, alertPercent: 80, createdAt: created },
    { id: uid(), categoryId: cat('Mercado'), amount: 120000, alertPercent: 80, createdAt: created },
    { id: uid(), categoryId: cat('Lazer'), amount: 40000, alertPercent: 80, createdAt: created },
  )
  const goal = (name: string, type: AppData['goals'][number]['type'], target: number, months: number | null, color: string, icon: string, tracking: 'manual' | 'account' = 'manual') => {
    const g = {
      id: uid(), name, type, target, deadline: months ? addMonths(today, months) : undefined, horizon: (months && months <= 12 ? 'short' : 'long') as 'short' | 'long',
      color, icon, tracking, accountId: tracking === 'account' ? savings.id : undefined, archived: false, createdAt: created,
    }
    d.goals.push(g)
    return g
  }
  goal('Reserva de emergência', 'emergency', 3000000, 18, '#1baf7a', 'shield', 'account')
  const trip = goal('Viagem de férias', 'saving', 800000, 8, '#2a78d6', 'plane')
  const phone = goal('Celular novo', 'purchase', 350000, 4, '#7C6CF0', 'smartphone')
  for (let i = 5; i >= 0; i--) {
    const date = addMonths(today, -i)
    d.goalContributions.push({ id: uid(), goalId: trip.id, amount: 60000, date, createdAt: `${date}T12:00:00.000Z` })
    if (i <= 3) d.goalContributions.push({ id: uid(), goalId: phone.id, amount: 45000, date, createdAt: `${date}T12:00:00.000Z` })
  }

  // investimentos (valores informados manualmente — sem cotações reais)
  const invest = (name: string, type: AppData['investments'][number]['type'], institution: string, amount: number, monthsAgo: number, current: number, color: string) => {
    const i = { id: uid(), name, type, institution, color, archived: false, createdAt: created }
    d.investments.push(i)
    const date = addMonths(today, -monthsAgo)
    d.investmentMovements.push({ id: uid(), investmentId: i.id, type: 'contribution', amount, date, createdAt: `${date}T12:00:00.000Z` })
    const vdate = addDays(today, -3)
    d.investmentValuations.push({ id: uid(), investmentId: i.id, value: current, date: vdate, createdAt: `${vdate}T12:00:00.000Z` })
  }
  invest('Tesouro Selic', 'tesouro', 'Corretora Exemplo', 500000, 6, 531400, '#2a78d6')
  invest('CDB liquidez diária', 'cdb', 'Banco Horizonte', 1000000, 5, 1052300, '#1baf7a')
  invest('Carteira de ações', 'acoes', 'Corretora Exemplo', 300000, 4, 284100, '#eb6834')
  invest('Fundos imobiliários', 'fii', 'Corretora Exemplo', 200000, 3, 209800, '#7C6CF0')
  invest('Criptomoedas', 'cripto', 'Exchange Exemplo', 100000, 2, 131000, '#eda100')

  d.settings.profileName = 'Visitante'
  d.meta.demo = true
  d.meta.onboarded = true
  return d
}

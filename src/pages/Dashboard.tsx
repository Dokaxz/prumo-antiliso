import { ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleCheck, CreditCard, Landmark, LayoutGrid, Plus, Sparkles, X } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CashflowChart, MonthColumns, RankedList, SegmentedBar, TrendArea, useChartColors } from '@/components/charts/Charts'
import { CardVisual } from '@/components/finance/CardVisual'
import { IconTile } from '@/components/icons'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, Meter, Money, Panel, PanelHeader } from '@/components/ui/Display'
import { Segmented } from '@/components/ui/Segmented'
import { markTransactionPaid } from '@/data/actions'
import { useFinance } from '@/data/store'
import { useUI } from '@/data/ui'
import { buildDemoData } from '@/domain/demo'
import { netWorthAt } from '@/domain/ledger'
import type { WidgetId } from '@/domain/model'
import { GOAL_STATUS_LABEL } from '@/domain/planning'
import { bucketSums, monthlySeries, PERIOD_LABEL, periodRange, sliceByCard, sliceByCategory, sumBetween, type PeriodKind } from '@/domain/periods'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addMonthKey, formatDate, formatMonth, monthEnd, monthKey, relativeDay } from '@/lib/dates'
import { formatPercent } from '@/lib/money'
import { cn } from '@/lib/utils'
import { savedToast } from '@/features/shared'

const SPAN: Record<WidgetId, string> = {
  overview: 'lg:col-span-12',
  monthly: 'lg:col-span-12',
  cashflow: 'lg:col-span-8',
  categories: 'lg:col-span-4',
  upcoming: 'lg:col-span-5',
  cards: 'lg:col-span-7',
  patrimony: 'lg:col-span-12',
  goals: 'lg:col-span-6',
  budgets: 'lg:col-span-6',
  byCard: 'lg:col-span-6',
  comparison: 'lg:col-span-6',
}

function Delta({ cur, prev, upIsGood }: { cur: number; prev: number; upIsGood: boolean }) {
  if (!prev) return <span className="text-[12px] text-fg-3">sem base anterior</span>
  const r = (cur - prev) / Math.abs(prev)
  const up = r > 0
  const good = up === upIsGood
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-[12px] font-medium', Math.abs(r) < 0.005 ? 'text-fg-3' : good ? 'text-good-ink' : 'text-bad-ink')}>
      <Icon className="size-3.5" aria-hidden />
      {formatPercent(Math.abs(r), 0)} vs período anterior
    </span>
  )
}

function GetStarted() {
  const data = useData()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const steps = [
    { done: data.accounts.length > 0, label: 'Cadastre uma conta', hint: 'Conta corrente, poupança ou dinheiro', icon: <Landmark />, run: () => openSheet({ type: 'account' }) },
    { done: data.cards.length > 0, label: 'Adicione um cartão de crédito', hint: 'Fechamento, vencimento e limite', icon: <CreditCard />, run: () => openSheet({ type: 'card' }) },
    {
      done: data.transactions.length + data.cardEntries.length > 0,
      label: 'Registre um gasto ou receita',
      hint: 'Pelo botão “Novo lançamento”',
      icon: <Plus />,
      run: () => (data.accounts.length ? openSheet({ type: 'transaction', txType: 'expense' }) : openSheet({ type: 'account' })),
    },
  ]
  const doneCount = steps.filter((s) => s.done).length
  return (
    <Panel className="relative p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pr-10 sm:pr-0">
          <h2 className="text-[17px] font-semibold text-fg">Vamos deixar o Antiliso com a sua cara</h2>
          <p className="text-[13px] text-fg-3">
            {doneCount} de {steps.length} passos concluídos. Seus dados ficam salvos neste navegador.
          </p>
        </div>
        <div className="flex gap-2">
          {data.accounts.length === 0 && (
            <Button variant="secondary" size="sm" icon={<Sparkles className="size-4" />} onClick={() => void useFinance.getState().replaceAll(buildDemoData(today))}>
              Explorar com dados fictícios
            </Button>
          )}
          {data.accounts.length > 0 && (
            <IconButton label="Ocultar guia" size="sm" className="absolute right-3 top-3" onClick={() => useFinance.getState().updateMeta({ onboarded: true })}>
              <X className="size-4" />
            </IconButton>
          )}
        </div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={s.run}
            className={cn('flex items-center gap-3 rounded-ctl border p-3 text-left transition-colors', s.done ? 'border-line bg-surface-2/60' : 'border-line-strong hover:border-primary hover:bg-primary-soft')}
          >
            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full [&>svg]:size-4', s.done ? 'bg-[color-mix(in_oklab,var(--good)_16%,transparent)] text-good-ink' : 'bg-primary-soft text-primary-ink')}>
              {s.done ? <Check /> : s.icon}
            </span>
            <span className="min-w-0">
              <span className={cn('block text-[13.5px] font-semibold', s.done ? 'text-fg-3 line-through' : 'text-fg')}>{s.label}</span>
              <span className="block truncate text-[12px] text-fg-3">{s.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Panel>
  )
}

export function Dashboard() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const navigate = useNavigate()
  const period = useUI((s) => s.period)
  const setPeriod = useUI((s) => s.setPeriod)
  const openSheet = useUI((s) => s.openSheet)
  const range = periodRange(period.kind, today, period.offset, data.settings.weekStartsOn)
  const chart = useChartColors()

  const stats = useMemo(() => {
    const income = sumBetween(d.incomes, range.start, range.end)
    const expense = sumBetween(d.expenses, range.start, range.end)
    const prevIncome = sumBetween(d.incomes, range.prevStart, range.prevEnd)
    const prevExpense = sumBetween(d.expenses, range.prevStart, range.prevEnd)
    const cardSpend = sumBetween(d.expenses.filter((r) => r.source === 'card'), range.start, range.end)
    const inc = bucketSums(d.incomes, range.buckets)
    const exp = bucketSums(d.expenses, range.buckets)
    return { income, expense, prevIncome, prevExpense, cardSpend, flow: range.buckets.map((b, i) => ({ label: b.label, income: inc[i], expense: exp[i] })) }
  }, [d, range.start, range.end, range.prevStart, range.prevEnd, range.buckets])
  const cats = useMemo(() => sliceByCategory(d.expenses, range.start, range.end, data.categories, 6), [d.expenses, range.start, range.end, data.categories])
  const byCard = useMemo(() => sliceByCard(d.expenses, range.start, range.end, data.cards), [d.expenses, range.start, range.end, data.cards])
  const patrimony = useMemo(() => {
    const cur = monthKey(today)
    return Array.from({ length: 12 }, (_, i) => addMonthKey(cur, i - 11)).map((k) => ({ label: formatMonth(k, 'short').replace('.', ''), value: netWorthAt(data, k === cur ? today : monthEnd(k)).total }))
  }, [data, today])
  const comparison = useMemo(() => {
    const cur = monthKey(today)
    const months = Array.from({ length: 6 }, (_, i) => addMonthKey(cur, i - 5))
    return monthlySeries(d.expenses, d.incomes, months).map((p) => ({ key: p.key, label: p.label, value: p.expense }))
  }, [d.expenses, d.incomes, today])

  const hasAccounts = data.accounts.length > 0
  if (!hasAccounts && !data.meta.demo) {
    return (
      <div className="space-y-5">
        <Panel>
          <EmptyState
            icon={<Sparkles />}
            title="Bem-vindo ao Antiliso"
            description="Seu controle financeiro completo: contas, cartões com faturas e parcelas, assinaturas, metas e investimentos. Comece cadastrando uma conta — ou explore tudo com dados fictícios."
            action={
              <>
                <Button variant="primary" icon={<Landmark className="size-4" />} onClick={() => openSheet({ type: 'account' })}>
                  Cadastrar primeira conta
                </Button>
                <Button variant="secondary" icon={<Sparkles className="size-4" />} onClick={() => void useFinance.getState().replaceAll(buildDemoData(today))}>
                  Ver com dados de demonstração
                </Button>
              </>
            }
          />
        </Panel>
        <GetStarted />
      </div>
    )
  }

  const visible = data.settings.dashboard.filter((w) => w.visible)
  const goals = d.goals.filter((g) => !g.goal.archived).slice(0, 4)
  const activeCards = d.cards.filter((c) => c.card.status !== 'cancelled')
  const cur = comparison[comparison.length - 1]
  const prev = comparison[comparison.length - 2]

  const widgets: Record<WidgetId, () => ReactNode> = {
    overview: () => (
      <div className="space-y-3">
        <section className="relative overflow-hidden rounded-card bg-hero p-5 text-hero-fg shadow-pop md:p-6">
          <div className="grid items-end gap-4 md:grid-cols-[1fr_minmax(0,46%)]">
            <div>
              <p className="text-[13px] opacity-75">Saldo disponível</p>
              <Money value={d.totalBalance} display className="mt-1 block text-[42px] font-semibold leading-none tracking-[-0.03em] md:text-[52px]" />
              <p className="mt-3 text-[13px] opacity-80">
                Patrimônio líquido <Money value={d.netWorth.total} className="font-semibold" />
              </p>
              <p className="text-[12px] opacity-60">contas + investimentos − dívidas de cartão</p>
            </div>
            <div className="-mb-2 hidden md:block" aria-hidden>
              <TrendArea data={patrimony} height={110} minimal color={chart.heroFg} stroke={chart.heroFg} name="Patrimônio" gradientId="hero-nw" />
            </div>
          </div>
        </section>
        <Panel className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x sm:divide-line">
          {(
            [
              ['Contas bancárias', d.bankBalance, '/contas'],
              ['Faturas em aberto', d.invoicesOpenTotal, '/cartoes'],
              ['Cartão no período', stats.cardSpend, '/cartoes'],
              ['Investimentos', d.investmentsTotal, '/investimentos'],
            ] as Array<[string, number, string]>
          ).map(([label, value, to]) => (
            <Link key={label} to={to} className="rounded-card px-4 py-3.5 transition-colors hover:bg-surface-2/60">
              <p className="text-[12px] text-fg-3">{label}</p>
              <Money value={value} className="mt-0.5 block text-[16px] font-semibold text-fg" />
            </Link>
          ))}
        </Panel>
      </div>
    ),
    monthly: () => (
      <Panel className="grid grid-cols-1 divide-line sm:grid-cols-3 sm:divide-x">
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Recebido · {range.label}</p>
          <Money value={stats.income} className="mt-1 block text-[20px] font-semibold text-pos-ink" />
          <Delta cur={stats.income} prev={stats.prevIncome} upIsGood />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Despesas · {range.label}</p>
          <Money value={stats.expense} className="mt-1 block text-[20px] font-semibold text-fg" />
          <Delta cur={stats.expense} prev={stats.prevExpense} upIsGood={false} />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Resultado do período</p>
          <Money value={stats.income - stats.expense} signed className={cn('mt-1 block text-[20px] font-semibold', stats.income - stats.expense < 0 ? 'text-bad-ink' : 'text-fg')} />
          <span className="text-[12px] text-fg-3">receitas − despesas (contas e cartões)</span>
        </div>
      </Panel>
    ),
    cashflow: () => (
      <Panel>
        <PanelHeader title="Receitas x despesas" description={range.label} />
        <div className="p-5 pt-14">
          <CashflowChart data={stats.flow} />
        </div>
      </Panel>
    ),
    categories: () => (
      <Panel>
        <PanelHeader title="Gastos por categoria" description={range.label} action={<Link to="/relatorios" className="text-[12.5px] font-medium text-primary-ink hover:underline">Relatório</Link>} />
        <div className="space-y-4 p-5">
          <SegmentedBar slices={cats.slices} />
          <RankedList items={cats.slices} onSelect={(id) => id !== 'others' && navigate(`/movimentacoes?categoria=${id}`)} />
        </div>
      </Panel>
    ),
    upcoming: () => (
      <Panel>
        <PanelHeader title="Próximos vencimentos" description="Próximos 30 dias" action={<Link to="/calendario" className="text-[12.5px] font-medium text-primary-ink hover:underline">Calendário</Link>} />
        <ul className="divide-y divide-line px-3 pb-2 pt-1">
          {d.upcoming.length === 0 && (
            <li className="flex flex-col items-center gap-2 py-8 text-center text-[13px] text-fg-3">
              <CircleCheck className="size-5" aria-hidden />
              Nada vencendo nos próximos 30 dias.
            </li>
          )}
          {d.upcoming.slice(0, 7).map((u) => (
            <li key={u.key} className="flex items-center gap-3 px-2 py-2.5">
              <button type="button" onClick={() => navigate(u.link)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-[13.5px] font-medium text-fg">{u.title}</span>
                <span className={cn('block text-[12px]', u.overdue ? 'text-bad-ink' : 'text-fg-3')}>
                  {formatDate(u.date, 'dayMonthShort')} · {relativeDay(u.date, today)} · {u.subtitle}
                </span>
              </button>
              <Money value={u.amount} className={cn('tnum text-[13.5px] font-semibold', u.kind === 'income' ? 'text-pos-ink' : 'text-fg')} />
              {u.kind === 'invoice' && u.cardId && (
                <Button size="sm" variant="soft" onClick={() => openSheet({ type: 'invoicePayment', cardId: u.cardId!, invoiceKey: u.invoiceKey })}>
                  Pagar
                </Button>
              )}
              {u.kind === 'bill' && u.transactionId && (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    const inv = markTransactionPaid(u.transactionId!, today)
                    if (inv) savedToast('Conta paga', inv)
                  }}
                >
                  Pagar
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    ),
    cards: () => (
      <Panel>
        <PanelHeader title="Cartões de crédito" description="Limite disponível e fatura atual" action={<Link to="/cartoes" className="text-[12.5px] font-medium text-primary-ink hover:underline">Ver cartões</Link>} />
        {activeCards.length === 0 ? (
          <EmptyState icon={<CreditCard />} title="Nenhum cartão" description="Cadastre um cartão para acompanhar faturas, parcelas e limite." action={<Button size="sm" variant="primary" onClick={() => openSheet({ type: 'card' })}>Adicionar cartão</Button>} />
        ) : (
          <ul className="space-y-3 p-5">
            {activeCards.slice(0, 4).map((c) => (
              <li key={c.card.id}>
                <button type="button" onClick={() => navigate(`/cartoes/${c.card.id}`)} className="flex w-full items-center gap-4 rounded-ctl p-1 text-left hover:bg-surface-2/60">
                  <div className="w-[92px] shrink-0">
                    <CardVisual appearance={c.card.appearance} brand={c.card.brand} title="" interactive={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-semibold text-fg">{c.card.nickname || c.card.name}</span>
                      {c.overdue.length > 0 && <Badge tone="bad">Fatura vencida</Badge>}
                    </div>
                    <Meter value={c.usage} size="sm" className="my-1.5" label="Uso do limite" />
                    <div className="flex justify-between text-[12px] text-fg-3">
                      <span>
                        Disponível <Money value={Math.max(0, c.limitAvailable)} className="font-medium text-fg-2" />
                      </span>
                      <span>
                        Fatura <Money value={c.current.total} className="font-medium text-fg-2" /> · vence {formatDate(c.current.dueDate, 'short')}
                      </span>
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    ),
    patrimony: () => (
      <Panel>
        <PanelHeader title="Evolução do patrimônio" description="Últimos 12 meses" />
        <div className="p-5 pt-14">
          <TrendArea data={patrimony} name="Patrimônio" gradientId="dash-nw" />
        </div>
      </Panel>
    ),
    goals: () => (
      <Panel>
        <PanelHeader title="Metas financeiras" action={<Link to="/planejamento" className="text-[12.5px] font-medium text-primary-ink hover:underline">Ver metas</Link>} />
        {goals.length === 0 ? (
          <EmptyState title="Nenhuma meta ainda" description="Defina objetivos como viagem ou reserva de emergência." action={<Button size="sm" variant="primary" onClick={() => openSheet({ type: 'goal' })}>Criar meta</Button>} />
        ) : (
          <ul className="space-y-4 p-5">
            {goals.map((g) => (
              <li key={g.goal.id}>
                <div className="flex items-center gap-3">
                  <IconTile name={g.goal.icon} color={g.goal.color} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-fg">{g.goal.name}</span>
                  <span className="text-[12px] text-fg-3">{GOAL_STATUS_LABEL[g.status]}</span>
                </div>
                <Meter value={g.pct} color={g.status === 'achieved' ? 'var(--good)' : g.goal.color} className="mt-2" label={g.goal.name} />
                <p className="mt-1 text-[12px] text-fg-3">
                  <Money value={g.current} className="font-medium text-fg-2" /> de <Money value={g.goal.target} /> · {formatPercent(Math.min(g.pct, 9.99), 0)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    ),
    budgets: () => (
      <Panel>
        <PanelHeader title="Orçamento do mês" action={<Link to="/planejamento" className="text-[12.5px] font-medium text-primary-ink hover:underline">Ajustar</Link>} />
        {d.budgets.length === 0 ? (
          <EmptyState title="Sem orçamento" description="Defina um limite de gastos mensal ou por categoria." action={<Button size="sm" variant="primary" onClick={() => openSheet({ type: 'budget' })}>Criar orçamento</Button>} />
        ) : (
          <ul className="space-y-4 p-5">
            {d.budgets.slice(0, 5).map((b) => (
              <li key={b.budget.id}>
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-medium text-fg">{b.category?.name ?? 'Todos os gastos'}</span>
                  <span className="tnum text-fg-3">
                    <Money value={b.spent} className="font-medium text-fg-2" /> / <Money value={b.limit} />
                  </span>
                </div>
                <Meter value={b.pct} className="mt-1.5" label={b.category?.name ?? 'Orçamento total'} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    ),
    byCard: () => (
      <Panel>
        <PanelHeader title="Gastos por cartão" description={range.label} />
        <div className="space-y-4 p-5">
          <SegmentedBar slices={byCard.slices} />
          <RankedList items={byCard.slices} emptyText="Sem compras no cartão neste período." />
        </div>
      </Panel>
    ),
    comparison: () => (
      <Panel>
        <PanelHeader
          title="Comparativo entre meses"
          description={
            cur && prev && prev.value > 0
              ? `${formatMonth(cur.key, 'month')}: ${cur.value >= prev.value ? '+' : '−'}${formatPercent(Math.abs(cur.value - prev.value) / prev.value, 0)} vs ${formatMonth(prev.key, 'month')}`
              : 'Despesas dos últimos 6 meses'
          }
        />
        <div className="p-5 pt-14">
          <MonthColumns data={comparison} highlight={cur?.key} />
        </div>
      </Panel>
    ),
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-fg md:text-2xl">
            {data.settings.profileName ? `Olá, ${data.settings.profileName.split(' ')[0]}` : 'Visão geral'}
          </h1>
          <p className="mt-1 text-[13.5px] text-fg-3">{formatDate(today, 'weekdayLong')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Segmented size="sm" label="Período" value={period.kind} onChange={(k: PeriodKind) => setPeriod({ kind: k, offset: 0 })} options={(Object.keys(PERIOD_LABEL) as PeriodKind[]).map((k) => ({ value: k, label: PERIOD_LABEL[k] }))} />
          <div className="flex items-center">
            <IconButton label="Período anterior" size="sm" onClick={() => setPeriod({ offset: period.offset - 1 })}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <button type="button" onClick={() => setPeriod({ offset: 0 })} className="min-w-[128px] rounded-ctl px-2 py-1 text-center text-[13px] font-medium capitalize text-fg hover:bg-surface-2" title="Voltar ao período atual">
              {range.label}
            </button>
            <IconButton label="Próximo período" size="sm" onClick={() => setPeriod({ offset: period.offset + 1 })}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
          <IconButton label="Personalizar dashboard" size="sm" onClick={() => navigate('/configuracoes?secao=dashboard')}>
            <LayoutGrid className="size-4" />
          </IconButton>
        </div>
      </div>
      {!data.meta.onboarded && !data.meta.demo && <GetStarted />}
      <div className="grid grid-flow-row-dense grid-cols-1 gap-5 lg:grid-cols-12">
        {visible.map((w) => (
          <div key={w.id} className={cn('min-w-0', SPAN[w.id])}>
            {widgets[w.id]()}
          </div>
        ))}
      </div>
    </div>
  )
}

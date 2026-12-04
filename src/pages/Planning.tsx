import { ChevronLeft, ChevronRight, Pencil, PiggyBank, Plus, Shield, Target, Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { IconTile } from '@/components/icons'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, Meter, Money, PageHeader, Panel, PanelHeader } from '@/components/ui/Display'
import { Tabs } from '@/components/ui/Segmented'
import { useUI } from '@/data/ui'
import { GOAL_TYPE_LABEL } from '@/domain/labels'
import { averageMonthlyExpense, budgetStatuses, GOAL_STATUS_LABEL, type GoalProgress } from '@/domain/planning'
import { sliceByCategory } from '@/domain/periods'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addMonthKey, formatDate, formatMonth, monthEnd, monthKey, monthStart } from '@/lib/dates'
import { formatPercent } from '@/lib/money'
import { cn } from '@/lib/utils'

function GoalCard({ g }: { g: GoalProgress }) {
  const openSheet = useUI((s) => s.openSheet)
  const tone = g.status === 'achieved' ? 'good' : g.status === 'behind' || g.status === 'overdue' ? 'warn' : g.status === 'on_track' ? 'primary' : 'neutral'
  return (
    <Panel className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <IconTile name={g.goal.icon} color={g.goal.color} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-fg">{g.goal.name}</p>
          <p className="text-[12.5px] text-fg-3">
            {GOAL_TYPE_LABEL[g.goal.type]} · {g.goal.horizon === 'short' ? 'curto prazo' : 'longo prazo'}
          </p>
        </div>
        <Badge tone={tone} icon={g.status === 'achieved' ? <Trophy /> : undefined}>
          {GOAL_STATUS_LABEL[g.status]}
        </Badge>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <Money value={g.current} display className="text-[24px] font-semibold leading-none tracking-[-0.02em] text-fg" />
        <span className="text-[12.5px] text-fg-3">
          de <Money value={g.goal.target} />
        </span>
      </div>
      <Meter value={g.pct} color={g.status === 'achieved' ? 'var(--good)' : g.goal.color} className="mt-2.5" label={`Progresso de ${g.goal.name}`} />
      <div className="mt-2 flex justify-between text-[12px] text-fg-3">
        <span>{formatPercent(Math.min(g.pct, 9.99), 0)}</span>
        {g.status !== 'achieved' && (
          <span>
            Faltam <Money value={g.remaining} className="font-medium text-fg-2" />
          </span>
        )}
      </div>
      {g.goal.deadline && g.status !== 'achieved' && (
        <p className="mt-3 rounded-ctl bg-surface-2 px-3 py-2 text-[12.5px] text-fg-2">
          Prazo {formatDate(g.goal.deadline)}
          {g.monthlyNeeded !== undefined && (
            <>
              {' '}
              · guarde <Money value={g.monthlyNeeded} className="font-semibold text-fg" />
              /mês por {g.monthsLeft} {g.monthsLeft === 1 ? 'mês' : 'meses'}
            </>
          )}
        </p>
      )}
      {g.goal.tracking === 'account' && <p className="mt-2 text-[11.5px] text-fg-3">Acompanha o saldo de uma conta.</p>}
      <div className="mt-auto flex gap-2 pt-4">
        {g.goal.tracking === 'manual' && (
          <Button size="sm" variant="soft" icon={<PiggyBank className="size-4" />} onClick={() => openSheet({ type: 'contribution', goalId: g.goal.id })}>
            Guardar / retirar
          </Button>
        )}
        <Button size="sm" variant="ghost" icon={<Pencil className="size-4" />} onClick={() => openSheet({ type: 'goal', id: g.goal.id })}>
          Editar
        </Button>
      </div>
    </Panel>
  )
}

export default function Planning() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const [tab, setTab] = useState<'budget' | 'goals'>('budget')
  const [offset, setOffset] = useState(0)
  const month = addMonthKey(monthKey(today), offset)
  const statuses = useMemo(() => budgetStatuses(data.budgets, data.categories, d.expenses, month, today), [data.budgets, data.categories, d.expenses, month, today])
  const budgetCats = new Set(data.budgets.map((b) => b.categoryId))
  const unbudgeted = sliceByCategory(d.expenses, monthStart(month), monthEnd(month), data.categories, 99).all.filter((s) => !budgetCats.has(s.id)).slice(0, 5)
  const avg = averageMonthlyExpense(d.expenses, today, 6)
  const goals = d.goals.filter((g) => !g.goal.archived)
  const hasEmergency = goals.some((g) => g.goal.type === 'emergency')

  return (
    <div>
      <PageHeader
        title="Metas e orçamento"
        description="Limites de gastos por mês e objetivos de curto e longo prazo."
        actions={
          tab === 'budget' ? (
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'budget' })}>
              Novo orçamento
            </Button>
          ) : (
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'goal' })}>
              Nova meta
            </Button>
          )
        }
      />
      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'budget', label: 'Orçamento', count: data.budgets.length },
          { value: 'goals', label: 'Metas', count: goals.length },
        ]}
      />

      {tab === 'budget' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel>
            <div className="flex items-center justify-between gap-2 px-5 pt-4">
              <h2 className="text-[15px] font-semibold text-fg">Orçamento de {formatMonth(month, 'long')}</h2>
              <div className="flex items-center gap-1">
                <IconButton label="Mês anterior" size="sm" onClick={() => setOffset((o) => o - 1)}>
                  <ChevronLeft className="size-4" />
                </IconButton>
                <Button size="sm" variant="ghost" onClick={() => setOffset(0)} disabled={offset === 0}>
                  Hoje
                </Button>
                <IconButton label="Próximo mês" size="sm" onClick={() => setOffset((o) => o + 1)}>
                  <ChevronRight className="size-4" />
                </IconButton>
              </div>
            </div>
            {statuses.length === 0 ? (
              <EmptyState
                icon={<Target />}
                title="Defina limites de gastos"
                description="Crie um limite para o mês inteiro ou por categoria. O app avisa quando você chegar perto e mostra a previsão até o fim do mês."
                action={
                  <Button variant="primary" onClick={() => openSheet({ type: 'budget' })}>
                    Criar orçamento
                  </Button>
                }
              />
            ) : (
              <ul className="space-y-5 p-5">
                {[...statuses]
                  .sort((a, b) => (a.budget.categoryId === null ? -1 : b.budget.categoryId === null ? 1 : b.pct - a.pct))
                  .map((s) => (
                    <li key={s.budget.id}>
                      <button type="button" className="block w-full text-left" onClick={() => openSheet({ type: 'budget', id: s.budget.id })}>
                        <div className="flex items-center gap-3">
                          {s.category ? <IconTile name={s.category.icon} color={s.category.color} size="sm" /> : <IconTile name="wallet" color="#2F6BFF" size="sm" />}
                          <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-fg">{s.category?.name ?? 'Todos os gastos'}</span>
                          {s.level !== 'ok' && <Badge tone={s.level === 'exceeded' ? 'bad' : 'warn'}>{s.level === 'exceeded' ? 'Ultrapassado' : 'Atenção'}</Badge>}
                          <span className="tnum text-[13px] text-fg-2">
                            <Money value={s.spent} className="font-semibold text-fg" /> / <Money value={s.limit} />
                          </span>
                        </div>
                        <Meter value={s.pct} className="mt-2" label={`Orçamento ${s.category?.name ?? 'total'}`} />
                        <div className="mt-1.5 flex justify-between text-[12px] text-fg-3">
                          <span>{s.remaining >= 0 ? <>Resta <Money value={s.remaining} /></> : <>Passou <Money value={-s.remaining} /></>}</span>
                          {offset === 0 && s.projected > s.spent && (
                            <span className={cn(s.projected > s.limit && 'text-warn-ink')}>
                              Previsão no fim do mês: <Money value={s.projected} />
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <PanelHeader title="Gastos sem orçamento" description={`Categorias com gastos em ${formatMonth(month, 'month')}`} />
            <ul className="space-y-2 p-5">
              {unbudgeted.length === 0 && <li className="text-[13px] text-fg-3">Tudo que você gastou já tem orçamento.</li>}
              {unbudgeted.map((u) => (
                <li key={u.id} className="flex items-center gap-3">
                  <IconTile name={u.icon} color={u.color} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-[13.5px] text-fg">{u.name}</span>
                  <Money value={u.amount} className="tnum text-[13px] font-medium text-fg" />
                </li>
              ))}
            </ul>
            {avg > 0 && (
              <p className="border-t border-line px-5 py-3 text-[12.5px] text-fg-3">
                Média dos últimos 6 meses: <Money value={avg} className="font-semibold text-fg" /> por mês.
              </p>
            )}
          </Panel>
        </div>
      ) : (
        <div className="space-y-5">
          {!hasEmergency && avg > 0 && (
            <Panel className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
              <IconTile name="shield" color="#1baf7a" size="lg" />
              <div className="flex-1">
                <p className="text-[14.5px] font-semibold text-fg">Reserva de emergência sugerida</p>
                <p className="text-[13px] text-fg-3">
                  Com gastos médios de <Money value={avg} />/mês, uma reserva de 6 meses seria <Money value={avg * 6} className="font-semibold text-fg" />.
                </p>
              </div>
              <Button variant="soft" icon={<Shield className="size-4" />} onClick={() => openSheet({ type: 'goal' })}>
                Criar reserva
              </Button>
            </Panel>
          )}
          {goals.length === 0 ? (
            <Panel>
              <EmptyState
                icon={<Target />}
                title="Crie sua primeira meta"
                description="Viagem, celular novo, reserva de emergência: defina o valor e o prazo e veja quanto guardar por mês."
                action={
                  <Button variant="primary" onClick={() => openSheet({ type: 'goal' })}>
                    Nova meta
                  </Button>
                }
              />
            </Panel>
          ) : (
            (['short', 'long'] as const).map((h) => {
              const items = goals.filter((g) => g.goal.horizon === h)
              if (!items.length) return null
              return (
                <section key={h}>
                  <h2 className="mb-3 text-[15px] font-semibold text-fg">{h === 'short' ? 'Curto prazo' : 'Longo prazo'}</h2>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {items.map((g) => (
                      <GoalCard key={g.goal.id} g={g} />
                    ))}
                  </div>
                </section>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

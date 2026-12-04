import { Check, ChevronDown, Ellipsis, Pause, Pencil, Play, Plus, Repeat, SkipForward, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IconTile } from '@/components/icons'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, Money, PageHeader, Panel } from '@/components/ui/Display'
import { Menu } from '@/components/ui/Menu'
import { Segmented } from '@/components/ui/Segmented'
import { postRecurringNow, remove, save, skipRecurring } from '@/data/actions'
import { useUI } from '@/data/ui'
import { FREQUENCY_LABEL, RECURRING_KIND_LABEL } from '@/domain/labels'
import type { Recurring } from '@/domain/model'
import { monthlyEquivalent } from '@/domain/recurring'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { formatDate, relativeDay } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { confirmAndDelete, savedToast } from '@/features/shared'

type Filter = 'all' | 'subscription' | 'bill' | 'income' | 'paused'

export default function RecurringPage() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    const id = params.get('id')
    if (id && data.recurrings.some((r) => r.id === id)) openSheet({ type: 'recurring', id })
    if (id) {
      params.delete('id')
      setParams(params, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const active = data.recurrings.filter((r) => r.active)
  const sum = (kind: Recurring['kind']) => active.filter((r) => r.kind === kind).reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency), 0)
  const next = [...active].filter((r) => r.kind !== 'income').sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1))[0]

  const history = useMemo(() => {
    const map = new Map<string, Array<{ id: string; date: string; amount: number }>>()
    for (const t of data.transactions) if (t.recurringId) map.set(t.recurringId, [...(map.get(t.recurringId) ?? []), { id: t.id, date: t.date, amount: t.amount }])
    for (const e of data.cardEntries) if (e.recurringId) map.set(e.recurringId, [...(map.get(e.recurringId) ?? []), { id: e.id, date: e.date, amount: e.amount }])
    for (const arr of map.values()) arr.sort((a, b) => (a.date < b.date ? 1 : -1))
    return map
  }, [data.transactions, data.cardEntries])

  const list = data.recurrings
    .filter((r) => (filter === 'all' ? r.active : filter === 'paused' ? !r.active : r.active && r.kind === filter))
    .sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1))

  return (
    <div>
      <PageHeader
        title="Assinaturas e recorrentes"
        description="Streaming, internet, aluguel, salário — tudo que se repete, com lançamento automático."
        actions={
          <Menu
            items={[
              { label: 'Nova assinatura', icon: <Repeat />, onSelect: () => openSheet({ type: 'recurring', kind: 'subscription' }) },
              { label: 'Nova conta fixa', icon: <Repeat />, onSelect: () => openSheet({ type: 'recurring', kind: 'bill' }) },
              { label: 'Nova receita recorrente', icon: <Repeat />, onSelect: () => openSheet({ type: 'recurring', kind: 'income' }) },
            ]}
            trigger={(p) => (
              <Button variant="primary" size="sm" icon={<Plus className="size-4" />} iconRight={<ChevronDown className="size-3.5" />} {...p}>
                Nova recorrência
              </Button>
            )}
          />
        }
      />

      <Panel className="mb-5 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Assinaturas por mês</p>
          <Money value={sum('subscription')} className="mt-1 block text-[18px] font-semibold text-fg" />
          <p className="text-[11.5px] text-fg-3">{active.filter((r) => r.kind === 'subscription').length} ativas</p>
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Contas fixas por mês</p>
          <Money value={sum('bill')} className="mt-1 block text-[18px] font-semibold text-fg" />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Receitas fixas por mês</p>
          <Money value={sum('income')} className="mt-1 block text-[18px] font-semibold text-pos-ink" />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Próxima cobrança</p>
          {next ? (
            <>
              <p className="mt-1 truncate text-[15px] font-semibold text-fg">{next.name}</p>
              <p className="text-[11.5px] text-fg-3">
                {formatDate(next.nextDate, 'dayMonthShort')} · {relativeDay(next.nextDate, today)}
              </p>
            </>
          ) : (
            <p className="mt-1 text-[13px] text-fg-3">—</p>
          )}
        </div>
      </Panel>

      <div className="no-scrollbar -mx-1 mb-3 overflow-x-auto px-1">
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Ativas' },
            { value: 'subscription', label: 'Assinaturas' },
            { value: 'bill', label: 'Contas fixas' },
            { value: 'income', label: 'Receitas' },
            { value: 'paused', label: 'Pausadas' },
          ]}
        />
      </div>

      <Panel className="p-2 md:p-3">
        {list.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title={data.recurrings.length ? 'Nada nesta lista' : 'Nenhuma recorrência cadastrada'}
            description="Cadastre assinaturas e contas fixas para ver o total mensal, receber alertas antes da cobrança e lançar tudo automaticamente — no cartão ou na conta."
            action={
              <Button variant="primary" onClick={() => openSheet({ type: 'recurring', kind: 'subscription' })}>
                Cadastrar assinatura
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((r) => {
              const via = r.source.kind === 'card' ? d.cardById.get(r.source.cardId) : d.accountById.get(r.source.accountId)
              const viaName = via ? ('nickname' in via ? via.nickname || via.name : via.name) : 'origem removida'
              const due = r.nextDate <= today
              const h = history.get(r.id) ?? []
              return (
                <li key={r.id} className="flex items-center gap-3 px-2 py-3">
                  <button type="button" onClick={() => openSheet({ type: 'recurring', id: r.id })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <IconTile name={r.icon} color={r.color} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[14px] font-medium text-fg">{r.name}</span>
                        {!r.active && <Badge>Pausada</Badge>}
                        {r.active && due && !r.autoPost && <Badge tone="warn">Registrar</Badge>}
                      </span>
                      <span className="block truncate text-[12.5px] text-fg-3">
                        {RECURRING_KIND_LABEL[r.kind]} · {FREQUENCY_LABEL[r.frequency].toLowerCase()} · {r.source.kind === 'card' ? 'cartão' : 'conta'} {viaName}
                        {h.length > 0 && ` · ${h.length} lançamento(s)`}
                      </span>
                    </span>
                    <span className="hidden shrink-0 text-right sm:block">
                      <span className="block text-[12.5px] text-fg-2">{r.active ? formatDate(r.nextDate, 'dayMonthShort') : '—'}</span>
                      <span className={cn('block text-[11.5px]', due && r.active ? 'text-warn-ink' : 'text-fg-3')}>{r.active ? relativeDay(r.nextDate, today) : ''}</span>
                    </span>
                    <span className="w-[100px] shrink-0 text-right">
                      <Money value={r.amount} className={cn('tnum block text-[14px] font-semibold', r.kind === 'income' ? 'text-pos-ink' : 'text-fg')} />
                      {r.frequency !== 'monthly' && (
                        <span className="block text-[11px] text-fg-3">
                          <Money value={monthlyEquivalent(r.amount, r.frequency)} />
                          /mês
                        </span>
                      )}
                    </span>
                  </button>
                  <Menu
                    items={[
                      {
                        label: 'Registrar próxima agora',
                        icon: <Check />,
                        disabled: !r.active,
                        onSelect: () => {
                          const inv = postRecurringNow(r.id)
                          if (inv) savedToast(`${r.name} lançada em ${formatDate(r.nextDate)}`, inv)
                        },
                      },
                      {
                        label: 'Pular próxima',
                        icon: <SkipForward />,
                        disabled: !r.active,
                        onSelect: () => {
                          const inv = skipRecurring(r.id)
                          if (inv) savedToast('Ocorrência pulada', inv)
                        },
                      },
                      { label: 'Editar', icon: <Pencil />, onSelect: () => openSheet({ type: 'recurring', id: r.id }) },
                      {
                        label: r.active ? 'Pausar' : 'Reativar',
                        icon: r.active ? <Pause /> : <Play />,
                        onSelect: () => savedToast(r.active ? 'Recorrência pausada' : 'Recorrência reativada', save('recurrings', { ...r, active: !r.active })),
                      },
                      'separator',
                      {
                        label: 'Excluir',
                        icon: <Trash2 />,
                        danger: true,
                        onSelect: () => void confirmAndDelete({ title: `Excluir ${r.name}?`, message: 'Os lançamentos já feitos continuam no histórico.', run: () => remove('recurrings', [r.id]), done: 'Recorrência excluída' }),
                      },
                    ]}
                    trigger={(p) => (
                      <IconButton label="Ações" size="sm" {...p}>
                        <Ellipsis className="size-4" />
                      </IconButton>
                    )}
                  />
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}

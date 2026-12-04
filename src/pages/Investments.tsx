import { ArrowDownLeft, ArrowUpRight, Ellipsis, Info, LineChart, Pencil, Plus, RefreshCw } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RankedList, SegmentedBar, TrendArea } from '@/components/charts/Charts'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, Money, PageHeader, Panel, PanelHeader } from '@/components/ui/Display'
import { Menu } from '@/components/ui/Menu'
import { useUI } from '@/data/ui'
import { INVESTMENT_TYPE_LABEL } from '@/domain/labels'
import { netWorthAt } from '@/domain/ledger'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addMonthKey, diffDays, formatDate, formatMonth, monthEnd, monthKey } from '@/lib/dates'
import { formatPercent } from '@/lib/money'
import { cn } from '@/lib/utils'

export default function Investments() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const [params, setParams] = useSearchParams()
  const list = d.investments.filter((i) => !i.investment.archived)
  const invested = list.reduce((s, i) => s + i.invested, 0)
  const current = list.reduce((s, i) => s + i.current, 0)
  const profit = current - invested

  useEffect(() => {
    const id = params.get('id')
    if (id && data.investments.some((i) => i.id === id)) openSheet({ type: 'investment', id })
    if (id) {
      params.delete('id')
      setParams(params, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const byType = useMemo(() => {
    const map = new Map<string, number>()
    for (const i of list) map.set(i.investment.type, (map.get(i.investment.type) ?? 0) + i.current)
    const palette = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#0ca30c', '#7C6CF0', '#e34948']
    const total = [...map.values()].reduce((s, v) => s + v, 0)
    return [...map.entries()]
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([type, amount], idx) => ({ id: type, name: INVESTMENT_TYPE_LABEL[type as keyof typeof INVESTMENT_TYPE_LABEL], color: palette[idx % palette.length], amount, share: total ? amount / total : 0 }))
  }, [list])

  const evolution = useMemo(() => {
    const cur = monthKey(today)
    return Array.from({ length: 12 }, (_, i) => addMonthKey(cur, i - 11)).map((k) => {
      const date = k === cur ? today : monthEnd(k)
      return { label: formatMonth(k, 'short').replace('.', ''), value: netWorthAt(data, date).total }
    })
  }, [data, today])

  return (
    <div>
      <PageHeader
        title="Investimentos e patrimônio"
        description="Cadastro e atualização manuais — nenhuma cotação é inventada."
        actions={
          <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'investment' })}>
            Novo investimento
          </Button>
        }
      />

      <Panel className="mb-5 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Valor investido</p>
          <Money value={invested} className="mt-1 block text-[18px] font-semibold text-fg" />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Valor atual</p>
          <Money value={current} className="mt-1 block text-[18px] font-semibold text-fg" />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">{profit >= 0 ? 'Lucro' : 'Prejuízo'}</p>
          <Money value={profit} signed className={cn('mt-1 block text-[18px] font-semibold', profit >= 0 ? 'text-good-ink' : 'text-bad-ink')} />
        </div>
        <div className="px-5 py-4">
          <p className="text-[12.5px] text-fg-3">Rentabilidade</p>
          <p className={cn('mt-1 text-[18px] font-semibold', profit >= 0 ? 'text-good-ink' : 'text-bad-ink')}>{invested > 0 ? formatPercent(profit / invested, 2, true) : '—'}</p>
        </div>
      </Panel>

      <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Evolução patrimonial" description="Contas + investimentos − dívidas de cartão" />
          <div className="p-5 pt-14">
            <TrendArea data={evolution} name="Patrimônio" gradientId="nw-inv" />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Distribuição" description="Por tipo de investimento" />
          <div className="space-y-4 p-5">
            <SegmentedBar slices={byType} />
            <RankedList items={byType} emptyText="Cadastre investimentos para ver a distribuição." />
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Seus investimentos" />
        {list.length === 0 ? (
          <EmptyState
            icon={<LineChart />}
            title="Nenhum investimento cadastrado"
            description="Tesouro Direto, CDB, LCI/LCA, ações, FIIs, ETFs, cripto e outros. Informe quanto aplicou e atualize o valor quando consultar seu extrato."
            action={
              <Button variant="primary" onClick={() => openSheet({ type: 'investment' })}>
                Adicionar investimento
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto p-2 md:p-3">
            <table className="w-full min-w-[640px] text-[13.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-fg-3">
                  <th className="px-2 py-2 font-medium">Investimento</th>
                  <th className="px-2 py-2 text-right font-medium">Investido</th>
                  <th className="px-2 py-2 text-right font-medium">Atual</th>
                  <th className="px-2 py-2 text-right font-medium">Resultado</th>
                  <th className="px-2 py-2 font-medium">Atualizado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((i) => {
                  const stale = !i.lastValuation || diffDays(i.lastValuation.date, today) > 30
                  return (
                    <tr key={i.investment.id} className="border-b border-line/60 last:border-0">
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: data.settings.monochrome ? 'var(--fg-3)' : i.investment.color }} aria-hidden />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-fg">{i.investment.name}</p>
                            <p className="truncate text-[12px] text-fg-3">
                              {INVESTMENT_TYPE_LABEL[i.investment.type]}
                              {i.investment.institution ? ` · ${i.investment.institution}` : ''}
                              {i.investment.ticker ? ` · ${i.investment.ticker}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="tnum px-2 py-3 text-right text-fg-2">
                        <Money value={i.invested} />
                      </td>
                      <td className="tnum px-2 py-3 text-right font-semibold text-fg">
                        <Money value={i.current} />
                      </td>
                      <td className={cn('tnum px-2 py-3 text-right font-medium', i.profit >= 0 ? 'text-good-ink' : 'text-bad-ink')}>
                        <Money value={i.profit} signed />
                        <span className="block text-[11.5px]">{i.invested > 0 ? formatPercent(i.returnPct, 2, true) : ''}</span>
                      </td>
                      <td className="px-2 py-3 text-[12.5px] text-fg-3">
                        {i.lastValuation ? formatDate(i.lastValuation.date) : 'nunca'}
                        {stale && (
                          <Badge tone="warn" className="ml-1.5">
                            atualizar
                          </Badge>
                        )}
                      </td>
                      <td className="px-1 py-3 text-right">
                        <Menu
                          items={[
                            { label: 'Atualizar valor', icon: <RefreshCw />, onSelect: () => openSheet({ type: 'valuation', investmentId: i.investment.id }) },
                            { label: 'Novo aporte', icon: <ArrowUpRight />, onSelect: () => openSheet({ type: 'investmentMovement', investmentId: i.investment.id, movementType: 'contribution' }) },
                            { label: 'Resgatar', icon: <ArrowDownLeft />, onSelect: () => openSheet({ type: 'investmentMovement', investmentId: i.investment.id, movementType: 'withdrawal' }) },
                            { label: 'Editar', icon: <Pencil />, onSelect: () => openSheet({ type: 'investment', id: i.investment.id }) },
                          ]}
                          trigger={(p) => (
                            <IconButton label="Ações" size="sm" {...p}>
                              <Ellipsis className="size-4" />
                            </IconButton>
                          )}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="flex items-start gap-2 border-t border-line px-5 py-3 text-[12px] text-fg-3">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Valor atual = última atualização que você informou + aportes − resgates feitos depois dela. Rentabilidade = resultado ÷ valor investido.
        </p>
      </Panel>
    </div>
  )
}

import { ArrowLeftRight, ArrowDownLeft, ArrowUpRight, Archive, Ellipsis, Landmark, Pencil, Plus, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { MovementRow } from '@/components/finance/MovementRow'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, Money, PageHeader, Panel, PanelHeader } from '@/components/ui/Display'
import { Switch } from '@/components/ui/Field'
import { Menu } from '@/components/ui/Menu'
import { save } from '@/data/actions'
import { useUI } from '@/data/ui'
import { ACCOUNT_TYPE_LABEL } from '@/domain/labels'
import { buildMovements } from '@/domain/ledger'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { formatMonth, monthEnd, monthKey } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { IconTile } from '@/components/icons'
import { savedToast } from '@/features/shared'

export default function Accounts() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [showArchived, setShowArchived] = useState(false)
  const accounts = data.accounts.filter((a) => showArchived || !a.archived)
  const selectedId = params.get('id') ?? accounts[0]?.id ?? ''
  const selected = data.accounts.find((a) => a.id === selectedId)
  const month = monthKey(today)

  const movements = useMemo(() => buildMovements(data), [data])

  // Saldo previsto no fim do mês: saldo atual + pendências do mês − faturas a vencer no mês
  const projected = useMemo(() => {
    const end = monthEnd(month)
    let p = d.totalBalance
    for (const t of data.transactions) {
      if (t.status !== 'pending' || t.date > end) continue
      const acc = d.accountById.get(t.accountId)
      if (!acc?.includeInTotal) continue
      p += t.type === 'income' ? t.amount : -t.amount
    }
    for (const t of data.transactions) {
      if (t.status === 'paid' && t.date > today && t.date <= end && d.accountById.get(t.accountId)?.includeInTotal) p += t.type === 'income' ? t.amount : -t.amount
    }
    for (const cs of d.cards) for (const inv of cs.invoices) if (inv.pending > 0 && inv.dueDate <= end && inv.status !== 'future') p -= inv.pending
    return p
  }, [d, data.transactions, month, today])

  const monthFlow = (id: string) => {
    let inSum = 0
    let outSum = 0
    for (const m of movements) {
      if (m.status !== 'paid' || !m.date.startsWith(month)) continue
      if (m.accountId === id) {
        if (m.kind === 'income') inSum += m.amount
        else if (m.kind === 'expense' || m.kind === 'invoice_payment' || m.kind === 'transfer' || (m.kind === 'investment' && m.subtype === 'contribution')) outSum += m.amount
        else if (m.kind === 'investment' && m.subtype === 'withdrawal') inSum += m.amount
      } else if (m.toAccountId === id) inSum += m.amount
    }
    return { inSum, outSum }
  }

  const history = useMemo(() => {
    if (!selected) return []
    const list = movements.filter((m) => m.status === 'paid' && m.date <= today && (m.accountId === selected.id || m.toAccountId === selected.id) && m.kind !== 'card')
    let running = d.balances.get(selected.id) ?? 0
    return list.slice(0, 120).map((m) => {
      const effect =
        m.kind === 'income' || (m.kind === 'transfer' && m.toAccountId === selected.id) || (m.kind === 'investment' && m.subtype === 'withdrawal') ? m.amount : -m.amount
      const row = { m, balance: running, effect }
      running -= effect
      return row
    })
  }, [selected, movements, d.balances, today])

  const others = data.accounts.filter((a) => !a.includeInTotal && !a.archived)
  const walletCash = data.accounts.filter((a) => a.includeInTotal && (a.type === 'wallet' || a.type === 'cash' || a.type === 'other')).reduce((s, a) => s + (d.balances.get(a.id) ?? 0), 0)

  return (
    <div>
      <PageHeader
        title="Contas e carteiras"
        description="Saldos de bancos, carteiras digitais e dinheiro."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<ArrowLeftRight className="size-4" />} onClick={() => openSheet({ type: 'transfer', fromAccountId: selected?.id })} disabled={data.accounts.filter((a) => !a.archived).length < 2}>
              Transferir
            </Button>
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'account' })}>
              Nova conta
            </Button>
          </>
        }
      />

      {data.accounts.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Landmark />}
            title="Cadastre sua primeira conta"
            description="Conta corrente, poupança, carteira digital ou dinheiro em espécie. Informe o saldo de hoje e o app passa a calcular tudo a partir das suas movimentações."
            action={
              <Button variant="primary" onClick={() => openSheet({ type: 'account' })}>
                Nova conta
              </Button>
            }
          />
        </Panel>
      ) : (
        <>
          <Panel className="mb-5 grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
            {(
              [
                ['Saldo total', d.totalBalance, 'Contas incluídas no total'],
                ['Em bancos', d.bankBalance, 'Corrente e poupança'],
                ['Carteiras e dinheiro', walletCash, 'Digitais e em espécie'],
                ['Previsto no fim do mês', projected, 'Com contas a pagar e faturas'],
              ] as Array<[string, number, string]>
            ).map(([l, v, h]) => (
              <div key={l} className="px-5 py-4">
                <p className="text-[12.5px] text-fg-3">{l}</p>
                <Money value={v} className={cn('mt-1 block text-[18px] font-semibold', v < 0 ? 'text-bad-ink' : 'text-fg')} />
                <p className="mt-0.5 text-[11.5px] text-fg-3">{h}</p>
              </div>
            ))}
          </Panel>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
            <div className="space-y-3">
              {accounts.map((a) => {
                const bal = d.balances.get(a.id) ?? 0
                const f = monthFlow(a.id)
                const active = a.id === selectedId
                return (
                  <div
                    key={a.id}
                    className={cn('relative rounded-card border bg-surface p-4 shadow-card transition-colors', active ? 'border-primary' : 'border-line hover:border-line-strong')}
                  >
                    <button type="button" className="absolute inset-0 rounded-card" aria-label={`Ver ${a.name}`} onClick={() => setParams({ id: a.id })} />
                    <div className="pointer-events-none relative flex items-start gap-3">
                      <IconTile name="landmark" color={a.color} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-semibold text-fg">{a.name}</p>
                        <p className="truncate text-[12.5px] text-fg-3">
                          {ACCOUNT_TYPE_LABEL[a.type]}
                          {a.institution ? ` · ${a.institution}` : ''}
                        </p>
                      </div>
                      <div className="pointer-events-auto">
                        <Menu
                          items={[
                            { label: 'Editar conta', icon: <Pencil />, onSelect: () => openSheet({ type: 'account', id: a.id }) },
                            { label: 'Nova despesa', icon: <ArrowUpRight />, onSelect: () => openSheet({ type: 'transaction', txType: 'expense', accountId: a.id }) },
                            { label: 'Nova receita', icon: <ArrowDownLeft />, onSelect: () => openSheet({ type: 'transaction', txType: 'income', accountId: a.id }) },
                            { label: 'Transferir daqui', icon: <ArrowLeftRight />, onSelect: () => openSheet({ type: 'transfer', fromAccountId: a.id }) },
                            { label: 'Importar extrato', icon: <Upload />, onSelect: () => navigate(`/importar?conta=${a.id}`) },
                            'separator',
                            {
                              label: a.archived ? 'Desarquivar' : 'Arquivar',
                              icon: <Archive />,
                              onSelect: () => savedToast(a.archived ? 'Conta reativada' : 'Conta arquivada', save('accounts', { ...a, archived: !a.archived })),
                            },
                          ]}
                          trigger={(p) => (
                            <IconButton label="Ações da conta" size="sm" {...p}>
                              <Ellipsis className="size-4" />
                            </IconButton>
                          )}
                        />
                      </div>
                    </div>
                    <div className="pointer-events-none relative mt-3 flex items-end justify-between gap-3">
                      <Money value={bal} display className={cn('text-[26px] font-semibold leading-none tracking-[-0.02em]', bal < 0 ? 'text-bad-ink' : 'text-fg')} />
                      <div className="text-right text-[12px] leading-tight">
                        <p className="text-pos-ink">
                          + <Money value={f.inSum} />
                        </p>
                        <p className="text-fg-3">
                          − <Money value={f.outSum} />
                        </p>
                      </div>
                    </div>
                    <div className="pointer-events-none relative mt-2 flex gap-1.5">
                      {!a.includeInTotal && <Badge>Fora do total</Badge>}
                      {a.archived && <Badge>Arquivada</Badge>}
                    </div>
                  </div>
                )
              })}
              <Switch checked={showArchived} onChange={setShowArchived} label="Mostrar contas arquivadas" className="px-1 pt-1" />
              {others.length > 0 && <p className="px-1 text-xs text-fg-3">{others.length} conta(s) fora do saldo total.</p>}
            </div>

            {selected && (
              <Panel>
                <PanelHeader
                  title={`Extrato · ${selected.name}`}
                  description={`Movimentações em ${formatMonth(month, 'month')} e anteriores, com saldo após cada lançamento.`}
                  action={
                    <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'transaction', txType: 'expense', accountId: selected.id })}>
                      Lançar
                    </Button>
                  }
                />
                <div className="p-2 md:p-3">
                  {history.length === 0 ? (
                    <EmptyState title="Sem movimentações nesta conta" description="Receitas, despesas, transferências, pagamentos de fatura e aplicações aparecem aqui." />
                  ) : (
                    history.map(({ m, balance }) => (
                      <div key={m.key} className="relative">
                        <MovementRow m={m} d={d} today={today} showDate />
                        <p className="-mt-1.5 pb-1.5 pr-12 text-right text-[11.5px] text-fg-3">
                          saldo <Money value={balance} className="tnum" />
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            )}
          </div>
        </>
      )}
    </div>
  )
}

import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Download, FileSpreadsheet, Search, SlidersHorizontal, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { MovementRow } from '@/components/finance/MovementRow'
import { Button } from '@/components/ui/Button'
import { EmptyState, Money, PageHeader, Panel } from '@/components/ui/Display'
import { Field, Input, Select } from '@/components/ui/Field'
import { Menu } from '@/components/ui/Menu'
import { Segmented } from '@/components/ui/Segmented'
import { useUI } from '@/data/ui'
import { buildMovements, type Movement } from '@/domain/ledger'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addDays, addMonthKey, diffDays, formatDate, monthEnd, monthKey, monthStart, relativeDay } from '@/lib/dates'
import { exportCSV, exportXLSX, slugDate, type ExportTable } from '@/lib/export'
import { formatMoney } from '@/lib/money'
import { normalize } from '@/lib/utils'
import { movementMeta } from '@/components/finance/MovementRow'

type PeriodPreset = 'month' | 'last_month' | '30d' | '90d' | 'year' | 'all' | 'custom'
type KindFilter = 'all' | 'income' | 'expense' | 'card' | 'transfer' | 'invoice_payment' | 'investment'

const KIND_OPTIONS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: 'Tudo' },
  { value: 'expense', label: 'Despesas' },
  { value: 'income', label: 'Receitas' },
  { value: 'card', label: 'Cartão' },
  { value: 'transfer', label: 'Transferências' },
  { value: 'invoice_payment', label: 'Faturas pagas' },
  { value: 'investment', label: 'Investimentos' },
]

function matchKind(m: Movement, k: KindFilter) {
  if (k === 'all') return true
  return m.kind === k
}

export default function Transactions() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const openSheet = useUI((s) => s.openSheet)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [preset, setPreset] = useState<PeriodPreset>(params.get('categoria') ? 'all' : 'month')
  const [from, setFrom] = useState(monthStart(monthKey(today)))
  const [to, setTo] = useState(monthEnd(monthKey(today)))
  const [kind, setKind] = useState<KindFilter>('all')
  const [categoryId, setCategoryId] = useState(params.get('categoria') ?? '')
  const [accountId, setAccountId] = useState('')
  const [cardId, setCardId] = useState('')
  const [status, setStatus] = useState<'all' | 'paid' | 'pending'>('all')
  const [tag, setTag] = useState('')
  const [sort, setSort] = useState<'recent' | 'old' | 'high' | 'low'>('recent')
  const [showFilters, setShowFilters] = useState(!!params.get('categoria'))
  const [limit, setLimit] = useState(150)

  // ?id= abre a edição direto (links da busca, alertas e calendário)
  useEffect(() => {
    const id = params.get('id')
    if (!id) return
    if (data.transactions.some((t) => t.id === id)) openSheet({ type: 'transaction', id })
    else if (data.transfers.some((t) => t.id === id)) openSheet({ type: 'transfer', id })
    params.delete('id')
    setParams(params, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  const range = useMemo((): [string, string] => {
    const mk = monthKey(today)
    switch (preset) {
      case 'month':
        return [monthStart(mk), monthEnd(mk)]
      case 'last_month':
        return [monthStart(addMonthKey(mk, -1)), monthEnd(addMonthKey(mk, -1))]
      case '30d':
        return [addDays(today, -29), today]
      case '90d':
        return [addDays(today, -89), today]
      case 'year':
        return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]
      case 'all':
        return ['0000-01-01', '9999-12-31']
      default:
        return [from <= to ? from : to, from <= to ? to : from]
    }
  }, [preset, from, to, today])

  const all = useMemo(() => buildMovements(data), [data])
  const tags = useMemo(() => [...new Set(all.flatMap((m) => m.tags))].sort(), [all])

  const filtered = useMemo(() => {
    const tokens = normalize(q).split(/\s+/).filter(Boolean)
    const out = all.filter((m) => {
      if (m.date < range[0] || m.date > range[1]) return false
      if (!matchKind(m, kind)) return false
      if (categoryId && m.categoryId !== categoryId) return false
      if (accountId && m.accountId !== accountId && m.toAccountId !== accountId) return false
      if (cardId && m.cardId !== cardId) return false
      if (status !== 'all' && m.status !== status) return false
      if (tag && !m.tags.includes(tag)) return false
      if (tokens.length) {
        const hay = normalize(
          [m.description, m.notes, m.tags.join(' '), m.categoryId ? d.categoryById.get(m.categoryId)?.name : '', formatMoney(m.amount), movementMeta(m, d).subtitle].join(' '),
        )
        if (!tokens.every((t) => hay.includes(t))) return false
      }
      return true
    })
    if (sort === 'old') out.reverse()
    else if (sort === 'high') out.sort((a, b) => b.amount - a.amount)
    else if (sort === 'low') out.sort((a, b) => a.amount - b.amount)
    return out
  }, [all, range, kind, categoryId, accountId, cardId, status, tag, q, sort, d])

  const totals = useMemo(() => {
    let inSum = 0
    let outSum = 0
    for (const m of filtered) {
      if (m.status !== 'paid') continue
      if (m.sign === 1) inSum += m.amount
      else if (m.sign === -1) outSum += m.amount
    }
    return { inSum, outSum }
  }, [filtered, kind])

  const groups = useMemo(() => {
    if (sort === 'high' || sort === 'low') return [{ date: '', items: filtered.slice(0, limit) }]
    const map = new Map<string, Movement[]>()
    for (const m of filtered.slice(0, limit)) {
      const arr = map.get(m.date) ?? []
      arr.push(m)
      map.set(m.date, arr)
    }
    return [...map.entries()].map(([date, items]) => ({ date, items }))
  }, [filtered, sort, limit])

  const activeFilters = [categoryId, accountId, cardId, tag, status !== 'all' ? status : ''].filter(Boolean).length

  function exportTable(): ExportTable {
    return {
      name: 'Movimentações',
      columns: [
        { header: 'Data', type: 'date' },
        { header: 'Descrição' },
        { header: 'Tipo' },
        { header: 'Categoria' },
        { header: 'Conta / cartão' },
        { header: 'Valor', type: 'money' },
        { header: 'Situação' },
        { header: 'Tags' },
      ],
      rows: filtered.map((m) => [
        m.date,
        m.description,
        KIND_OPTIONS.find((k) => matchKind(m, k.value) && k.value !== 'all')?.label ?? '',
        m.categoryId ? (d.categoryById.get(m.categoryId)?.name ?? '') : '',
        movementMeta(m, d).subtitle,
        m.sign === -1 ? -m.amount : m.amount,
        m.status === 'paid' ? 'Realizada' : 'Pendente',
        m.tags.join(', '),
      ]),
    }
  }

  return (
    <div>
      <PageHeader
        title="Movimentações"
        description="Receitas, despesas, compras no cartão e transferências em um só lugar."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={<Upload className="size-4" />} onClick={() => navigate('/importar')}>
              Importar extrato
            </Button>
            <Button variant="secondary" size="sm" icon={<ArrowLeftRight className="size-4" />} onClick={() => openSheet({ type: 'transfer' })}>
              Transferir
            </Button>
            <Button variant="secondary" size="sm" icon={<ArrowDownLeft className="size-4" />} onClick={() => openSheet({ type: 'transaction', txType: 'income' })}>
              Receita
            </Button>
            <Button variant="primary" size="sm" icon={<ArrowUpRight className="size-4" />} onClick={() => openSheet({ type: 'transaction', txType: 'expense' })}>
              Despesa
            </Button>
          </>
        }
      />

      <Panel className="mb-4 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, categoria, valor, tag…" className="pl-9" aria-label="Buscar movimentações" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Período"
              value={preset}
              onChange={(e) => setPreset(e.target.value as PeriodPreset)}
              className="h-9 w-[170px]"
              options={[
                { value: 'month', label: 'Este mês' },
                { value: 'last_month', label: 'Mês passado' },
                { value: '30d', label: 'Últimos 30 dias' },
                { value: '90d', label: 'Últimos 90 dias' },
                { value: 'year', label: 'Este ano' },
                { value: 'all', label: 'Todo o período' },
                { value: 'custom', label: 'Personalizado…' },
              ]}
            />
            <Select
              aria-label="Ordenar"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="h-9 w-[160px]"
              options={[
                { value: 'recent', label: 'Mais recentes' },
                { value: 'old', label: 'Mais antigas' },
                { value: 'high', label: 'Maior valor' },
                { value: 'low', label: 'Menor valor' },
              ]}
            />
            <Button size="sm" variant={showFilters || activeFilters ? 'soft' : 'secondary'} icon={<SlidersHorizontal className="size-4" />} onClick={() => setShowFilters((v) => !v)}>
              Filtros{activeFilters ? ` (${activeFilters})` : ''}
            </Button>
            <Menu
              items={[
                { label: 'Exportar CSV', icon: <Download />, onSelect: () => exportCSV(`antiliso-movimentacoes-${slugDate()}.csv`, exportTable()) },
                { label: 'Exportar Excel', icon: <FileSpreadsheet />, onSelect: () => exportXLSX(`antiliso-movimentacoes-${slugDate()}.xlsx`, [exportTable()]) },
              ]}
              trigger={(p) => (
                <Button size="sm" variant="secondary" icon={<Download className="size-4" />} {...p}>
                  Exportar
                </Button>
              )}
            />
          </div>
        </div>
        {preset === 'custom' && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
            <Field label="De">
              <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </Field>
            <Field label="Até">
              <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="no-scrollbar -mx-1 mt-3 overflow-x-auto px-1">
          <Segmented size="sm" value={kind} onChange={setKind} options={KIND_OPTIONS} />
        </div>
        {showFilters && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-line pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Categoria">
              <Select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={[
                  { value: '', label: 'Todas' },
                  ...data.categories.map((c) => ({ value: c.id, label: c.name, group: c.kind === 'income' ? 'Receitas' : 'Despesas' })),
                ]}
              />
            </Field>
            <Field label="Conta">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} options={[{ value: '', label: 'Todas' }, ...data.accounts.map((a) => ({ value: a.id, label: a.name }))]} />
            </Field>
            <Field label="Cartão">
              <Select value={cardId} onChange={(e) => setCardId(e.target.value)} options={[{ value: '', label: 'Todos' }, ...data.cards.map((c) => ({ value: c.id, label: c.nickname || c.name }))]} />
            </Field>
            <Field label="Situação">
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                options={[
                  { value: 'all', label: 'Todas' },
                  { value: 'paid', label: 'Realizadas' },
                  { value: 'pending', label: 'Pendentes (a pagar / receber)' },
                ]}
              />
            </Field>
            <Field label="Tag">
              <Select value={tag} onChange={(e) => setTag(e.target.value)} options={[{ value: '', label: 'Todas' }, ...tags.map((t) => ({ value: t, label: `#${t}` }))]} />
            </Field>
            {activeFilters > 0 && (
              <Button
                size="sm"
                variant="ghost"
                icon={<X className="size-4" />}
                className="justify-self-start"
                onClick={() => {
                  setCategoryId('')
                  setAccountId('')
                  setCardId('')
                  setTag('')
                  setStatus('all')
                }}
              >
                Limpar filtros
              </Button>
            )}
          </div>
        )}
      </Panel>

      <div className="mb-4 grid grid-cols-3 gap-3">
        {(
          [
            ['Entradas', totals.inSum, 'text-pos-ink'],
            ['Saídas', totals.outSum, 'text-fg'],
            ['Resultado', totals.inSum - totals.outSum, 'text-fg'],
          ] as Array<[string, number, string]>
        ).map(([label, v, cls]) => (
          <Panel key={label} className="px-4 py-3">
            <p className="text-[12px] text-fg-3">{label}</p>
            <Money value={v} signed={label === 'Resultado'} className={`mt-0.5 block text-[15px] font-semibold md:text-[17px] ${cls}`} />
          </Panel>
        ))}
      </div>

      <Panel className="p-2 md:p-3">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Search />}
            title={all.length ? 'Nada encontrado com esses filtros' : 'Nenhuma movimentação ainda'}
            description={all.length ? 'Tente outro período, tipo ou termo de busca.' : 'Registre receitas e despesas da conta ou compras no cartão. Tudo aparece aqui em ordem de data.'}
            action={
              !all.length && (
                <>
                  <Button variant="primary" onClick={() => openSheet({ type: 'transaction', txType: 'expense' })}>
                    Registrar primeira despesa
                  </Button>
                  <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => navigate('/importar')}>
                    Importar extrato do banco
                  </Button>
                </>
              )
            }
          />
        ) : (
          <div>
            {groups.map((g) => {
              const dayNet = g.items.reduce((s, m) => s + (m.status === 'paid' ? m.sign * m.amount : 0), 0)
              return (
                <section key={g.date || 'all'} className="mb-1">
                  {g.date && (
                    <div className="flex items-center justify-between px-2 pb-1 pt-3 text-[12.5px]">
                      <span className="font-medium text-fg-2">
                        {formatDate(g.date, 'weekdayLong')}
                        {Math.abs(diffDays(today, g.date)) <= 1 && ` · ${relativeDay(g.date, today)}`}
                      </span>
                      {dayNet !== 0 && <Money value={dayNet} signed className="tnum text-fg-3" />}
                    </div>
                  )}
                  {g.items.map((m) => (
                    <MovementRow key={m.key} m={m} d={d} today={today} showDate={!g.date} />
                  ))}
                </section>
              )
            })}
            {filtered.length > limit && (
              <div className="flex justify-center p-3">
                <Button variant="secondary" onClick={() => setLimit((l) => l + 150)}>
                  Mostrar mais ({filtered.length - limit} restantes)
                </Button>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  )
}

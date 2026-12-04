import { Download, FileSpreadsheet, FileText } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { CashflowChart, RankedList, SegmentedBar, TrendArea } from '@/components/charts/Charts'
import { Button } from '@/components/ui/Button'
import { Money, PageHeader, Panel } from '@/components/ui/Display'
import { Checkbox, Field, Input, Select } from '@/components/ui/Field'
import { Tabs } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/Toast'
import { FREQUENCY_LABEL, RECURRING_KIND_LABEL } from '@/domain/labels'
import { netWorthAt, type FlowRecord } from '@/domain/ledger'
import { monthlySeries, sliceByCategory } from '@/domain/periods'
import { monthlyEquivalent } from '@/domain/recurring'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addMonthKey, formatDate, formatMonth, monthEnd, monthKey, monthRange, monthStart } from '@/lib/dates'
import { exportCSV, exportPDF, exportXLSX, slugDate, type ExportTable } from '@/lib/export'
import { formatPercent } from '@/lib/money'
import { cn } from '@/lib/utils'

type Preset = 'month' | 'last_month' | '3m' | '6m' | '12m' | 'year' | 'custom'
type Tab = 'monthly' | 'categories' | 'cards' | 'income' | 'patrimony' | 'installments' | 'recurring'

const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'monthly', label: 'Mês a mês' },
  { value: 'categories', label: 'Por categoria' },
  { value: 'cards', label: 'Por cartão' },
  { value: 'income', label: 'Receitas' },
  { value: 'patrimony', label: 'Patrimônio' },
  { value: 'installments', label: 'Parcelas futuras' },
  { value: 'recurring', label: 'Recorrentes' },
]

function ReportTable({ t }: { t: ExportTable }) {
  if (!t.rows.length) return <p className="py-8 text-center text-[13px] text-fg-3">Sem dados para os filtros escolhidos.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-[12px] text-fg-3">
            {t.columns.map((c) => (
              <th key={c.header} className={cn('px-2 py-2 font-medium', c.type === 'money' || c.type === 'percent' || c.type === 'number' ? 'text-right' : 'text-left')}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i} className="border-b border-line/60 last:border-0">
              {t.columns.map((c, ci) => {
                const v = r[ci]
                let content: ReactNode = v ?? ''
                if (c.type === 'money' && typeof v === 'number') content = <Money value={v} />
                else if (c.type === 'percent' && typeof v === 'number') content = formatPercent(v, 1)
                else if (c.type === 'date' && typeof v === 'string') content = formatDate(v)
                return (
                  <td key={ci} className={cn('tnum px-2 py-2', c.type === 'money' || c.type === 'percent' || c.type === 'number' ? 'text-right' : 'text-left', ci === 0 ? 'text-fg' : 'text-fg-2')}>
                    {content}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Reports() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('monthly')
  const [preset, setPreset] = useState<Preset>('6m')
  const [from, setFrom] = useState(monthStart(addMonthKey(monthKey(today), -5)))
  const [to, setTo] = useState(today)
  const [src, setSrc] = useState({ account: true, card: true })
  const [categoryId, setCategoryId] = useState('')
  const [cardId, setCardId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [busy, setBusy] = useState(false)

  const [start, end] = useMemo((): [string, string] => {
    const mk = monthKey(today)
    switch (preset) {
      case 'month':
        return [monthStart(mk), monthEnd(mk)]
      case 'last_month':
        return [monthStart(addMonthKey(mk, -1)), monthEnd(addMonthKey(mk, -1))]
      case '3m':
        return [monthStart(addMonthKey(mk, -2)), monthEnd(mk)]
      case '6m':
        return [monthStart(addMonthKey(mk, -5)), monthEnd(mk)]
      case '12m':
        return [monthStart(addMonthKey(mk, -11)), monthEnd(mk)]
      case 'year':
        return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`]
      default:
        return from <= to ? [from, to] : [to, from]
    }
  }, [preset, from, to, today])
  const months = monthRange(monthKey(start), monthKey(end))
  const periodLabel = `${formatDate(start)} a ${formatDate(end)}`

  const keep = (r: FlowRecord) =>
    r.date >= start &&
    r.date <= end &&
    src[r.source] &&
    (!categoryId || r.categoryId === categoryId) &&
    (!cardId || r.cardId === cardId) &&
    (!accountId || r.accountId === accountId)
  const expenses = useMemo(() => d.expenses.filter(keep), [d.expenses, start, end, src, categoryId, cardId, accountId]) // eslint-disable-line react-hooks/exhaustive-deps
  const incomes = useMemo(() => d.incomes.filter(keep), [d.incomes, start, end, src, categoryId, cardId, accountId]) // eslint-disable-line react-hooks/exhaustive-deps

  const report = useMemo((): { chart?: ReactNode; tables: ExportTable[] } => {
    switch (tab) {
      case 'monthly': {
        const pts = monthlySeries(expenses, incomes, months)
        return {
          chart: <CashflowChart data={pts.map((p) => ({ label: p.label, income: p.income, expense: p.expense }))} />,
          tables: [
            {
              name: 'Resumo mensal',
              columns: [{ header: 'Mês' }, { header: 'Receitas', type: 'money' }, { header: 'Despesas', type: 'money' }, { header: 'Resultado', type: 'money' }],
              rows: pts.map((p) => [formatMonth(p.key, 'title'), p.income, p.expense, p.result]),
            },
          ],
        }
      }
      case 'categories':
      case 'income': {
        const recs = tab === 'income' ? incomes : expenses
        const s = sliceByCategory(recs, start, end, data.categories, 6)
        return {
          chart: (
            <div className="space-y-4">
              <SegmentedBar slices={s.slices} />
              <RankedList items={s.all.slice(0, 12)} />
            </div>
          ),
          tables: [
            {
              name: tab === 'income' ? 'Receitas por categoria' : 'Gastos por categoria',
              columns: [{ header: 'Categoria' }, { header: 'Total', type: 'money' }, { header: 'Participação', type: 'percent' }, { header: 'Média mensal', type: 'money' }],
              rows: s.all.map((x) => [x.name, x.amount, x.share, Math.round(x.amount / Math.max(1, months.length))]),
            },
          ],
        }
      }
      case 'cards': {
        const rows = d.cards.map((cs) => {
          const spent = expenses.filter((r) => r.cardId === cs.card.id).reduce((s, r) => s + r.amount, 0)
          return [cs.card.nickname || cs.card.name, spent, cs.current.total, cs.limitUsed, cs.card.limit] as Array<string | number>
        })
        const total = rows.reduce((s, r) => s + (r[1] as number), 0)
        const palette = d.cards.map((c) => c.card.appearance.color1)
        return {
          chart: (
            <RankedList
              items={rows
                .map((r, i) => ({ id: String(i), name: String(r[0]), color: palette[i], amount: r[1] as number, share: total ? (r[1] as number) / total : 0 }))
                .filter((x) => x.amount > 0)
                .sort((a, b) => b.amount - a.amount)}
              emptyText="Sem gastos em cartão no período (verifique se a origem 'Cartões' está marcada)."
            />
          ),
          tables: [
            {
              name: 'Gastos por cartão',
              columns: [{ header: 'Cartão' }, { header: 'Gasto no período', type: 'money' }, { header: 'Fatura atual', type: 'money' }, { header: 'Limite comprometido', type: 'money' }, { header: 'Limite total', type: 'money' }],
              rows,
            },
          ],
        }
      }
      case 'patrimony': {
        const pts = months.map((k) => {
          const date = k === monthKey(today) ? today : monthEnd(k) > today ? today : monthEnd(k)
          return { k, ...netWorthAt(data, date) }
        })
        return {
          chart: <TrendArea data={pts.map((p) => ({ label: formatMonth(p.k, 'short').replace('.', ''), value: p.total }))} name="Patrimônio" gradientId="nw-rep" />,
          tables: [
            {
              name: 'Evolução do patrimônio',
              columns: [{ header: 'Mês' }, { header: 'Contas', type: 'money' }, { header: 'Investimentos', type: 'money' }, { header: 'Dívida de cartões', type: 'money' }, { header: 'Patrimônio líquido', type: 'money' }],
              rows: pts.map((p) => [formatMonth(p.k, 'title'), p.accounts, p.investments, p.cardDebt, p.total]),
            },
          ],
        }
      }
      case 'installments': {
        const rows: Array<Array<string | number>> = []
        for (const cs of d.cards) {
          if (cardId && cs.card.id !== cardId) continue
          for (const inv of cs.invoices) {
            if (inv.dueDate < today) continue
            for (const it of inv.items) if (it.installments > 1 && it.amount > 0) rows.push([inv.dueDate, cs.card.nickname || cs.card.name, it.description, `${it.installment}/${it.installments}`, it.amount])
          }
        }
        rows.sort((a, b) => (a[0] < b[0] ? -1 : 1))
        const byMonth = new Map<string, number>()
        for (const r of rows) byMonth.set(String(r[0]).slice(0, 7), (byMonth.get(String(r[0]).slice(0, 7)) ?? 0) + (r[4] as number))
        return {
          tables: [
            {
              name: 'Parcelas futuras por mês',
              columns: [{ header: 'Mês da fatura' }, { header: 'Total em parcelas', type: 'money' }],
              rows: [...byMonth.entries()].map(([k, v]) => [formatMonth(k, 'title'), v]),
            },
            {
              name: 'Parcelas futuras',
              columns: [{ header: 'Vencimento', type: 'date' }, { header: 'Cartão' }, { header: 'Compra' }, { header: 'Parcela' }, { header: 'Valor', type: 'money' }],
              rows,
            },
          ],
        }
      }
      case 'recurring': {
        const list = data.recurrings.filter((r) => r.active)
        return {
          tables: [
            {
              name: 'Despesas e receitas recorrentes',
              columns: [{ header: 'Nome' }, { header: 'Tipo' }, { header: 'Frequência' }, { header: 'Valor', type: 'money' }, { header: 'Por mês', type: 'money' }, { header: 'Próxima', type: 'date' }],
              rows: list.map((r) => [r.name, RECURRING_KIND_LABEL[r.kind], FREQUENCY_LABEL[r.frequency], r.amount, monthlyEquivalent(r.amount, r.frequency), r.nextDate]),
            },
          ],
        }
      }
    }
  }, [tab, expenses, incomes, months, start, end, data, d, today, cardId]) // eslint-disable-line react-hooks/exhaustive-deps

  const title = TABS.find((t) => t.value === tab)!.label
  const file = `antiliso-relatorio-${tab}-${slugDate()}`

  return (
    <div>
      <PageHeader
        title="Relatórios"
        description="Filtre por período, origem, categoria, cartão e conta. Exporte em CSV, Excel ou PDF."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={<Download className="size-4" />} onClick={() => exportCSV(`${file}.csv`, report.tables[report.tables.length - 1])}>
              CSV
            </Button>
            <Button size="sm" variant="secondary" icon={<FileSpreadsheet className="size-4" />} onClick={() => exportXLSX(`${file}.xlsx`, report.tables)}>
              Excel
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              icon={<FileText className="size-4" />}
              onClick={async () => {
                setBusy(true)
                try {
                  await exportPDF(`${file}.pdf`, `Relatório · ${title}`, periodLabel, report.tables, data.settings.primaryColor)
                } catch (e) {
                  toast.error('Não foi possível gerar o PDF', { description: e instanceof Error ? e.message : undefined })
                } finally {
                  setBusy(false)
                }
              }}
            >
              PDF
            </Button>
          </>
        }
      />
      <Panel className="mb-5 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Período">
            <Select
              value={preset}
              onChange={(e) => setPreset(e.target.value as Preset)}
              options={[
                { value: 'month', label: 'Este mês' },
                { value: 'last_month', label: 'Mês passado' },
                { value: '3m', label: 'Últimos 3 meses' },
                { value: '6m', label: 'Últimos 6 meses' },
                { value: '12m', label: 'Últimos 12 meses' },
                { value: 'year', label: 'Este ano' },
                { value: 'custom', label: 'Personalizado' },
              ]}
            />
          </Field>
          <Field label="Categoria">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} options={[{ value: '', label: 'Todas' }, ...data.categories.map((c) => ({ value: c.id, label: c.name, group: c.kind === 'income' ? 'Receitas' : 'Despesas' }))]} />
          </Field>
          <Field label="Cartão">
            <Select value={cardId} onChange={(e) => setCardId(e.target.value)} options={[{ value: '', label: 'Todos' }, ...data.cards.map((c) => ({ value: c.id, label: c.nickname || c.name }))]} />
          </Field>
          <Field label="Conta">
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} options={[{ value: '', label: 'Todas' }, ...data.accounts.map((a) => ({ value: a.id, label: a.name }))]} />
          </Field>
          <Field label="Origem dos valores">
            <div className="flex h-10 flex-wrap items-center gap-x-3 gap-y-1">
              <Checkbox checked={src.account} onChange={(v) => setSrc({ ...src, account: v })} label="Contas" />
              <Checkbox checked={src.card} onChange={(v) => setSrc({ ...src, card: v })} label="Cartões" />
            </div>
          </Field>
        </div>
        {preset === 'custom' && (
          <div className="mt-3 grid max-w-md grid-cols-2 gap-3">
            <Field label="De">
              <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </Field>
            <Field label="Até">
              <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
            </Field>
          </div>
        )}
      </Panel>
      <Tabs className="mb-5" value={tab} onChange={setTab} tabs={TABS} />
      <div className={cn('grid grid-cols-1 gap-5', report.chart ? 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]' : '')}>
        {report.chart && (
          <Panel className="p-5 pt-14">
            <h2 className="-mt-9 mb-5 text-[15px] font-semibold text-fg">{title}</h2>
            {report.chart}
          </Panel>
        )}
        <div className="space-y-5">
          {report.tables.map((t) => (
            <Panel key={t.name} className="p-4">
              <h3 className="mb-2 text-[14px] font-semibold text-fg">{t.name}</h3>
              <ReportTable t={t} />
            </Panel>
          ))}
        </div>
      </div>
      <p className="mt-4 text-[12px] text-fg-3">
        Período: {periodLabel}. Compras parceladas contam mês a mês; pagamentos de fatura e transferências não entram como despesa.
      </p>
    </div>
  )
}

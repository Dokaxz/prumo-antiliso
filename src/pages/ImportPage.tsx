import { CircleCheck, FileUp, Info, Landmark, CreditCard, RotateCcw, ShieldCheck, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge, Money, PageHeader, Panel } from '@/components/ui/Display'
import { Checkbox, Field, Select, type Option } from '@/components/ui/Field'
import { toast } from '@/components/ui/Toast'
import { save, saveMany, undo } from '@/data/actions'
import { getData } from '@/data/store'
import type { Patch } from '@/data/store'
import { useUI } from '@/data/ui'
import {
  ACCOUNT_ROW_TYPES,
  buildPreview,
  CARD_ROW_TYPES,
  commitImport,
  guessCardInversion,
  guessInvoiceKey,
  ROW_TYPE_LABEL,
  suggestCategory,
  type ImportTarget,
  type PreviewRow,
  type RowType,
} from '@/domain/importer'
import { accountBalances } from '@/domain/ledger'
import { useData } from '@/hooks/useFinance'
import { addMonthKey, formatDate, formatMonth } from '@/lib/dates'
import { formatMoney, type Cents } from '@/lib/money'
import { csvToRaw, decodeFile, parseStatement, type CsvMapping, type ParsedStatement } from '@/lib/statement'
import { cn } from '@/lib/utils'
import { savedToast } from '@/features/shared'

const MAX_BYTES = 15 * 1024 * 1024

function parseTarget(key: string): ImportTarget | null {
  const [kind, id] = key.split(':')
  if (!id) return null
  return kind === 'card' ? { kind: 'card', id } : kind === 'account' ? { kind: 'account', id } : null
}

const NEEDS_CATEGORY: RowType[] = ['expense', 'income', 'purchase', 'refund']

export default function ImportPage() {
  const data = useData()
  const openSheet = useUI((s) => s.openSheet)
  const [params] = useSearchParams()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<ParsedStatement | null>(null)
  const [mapping, setMapping] = useState<CsvMapping | null>(null)
  const [targetKey, setTargetKey] = useState(() => (params.get('cartao') ? `card:${params.get('cartao')}` : params.get('conta') ? `account:${params.get('conta')}` : ''))
  const [invert, setInvert] = useState(false)
  const [rows, setRows] = useState<PreviewRow[]>([])
  const [invoiceKey, setInvoiceKey] = useState('')
  const [createInstallments, setCreateInstallments] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<{ count: number; inverse: Patch; targetKey: string } | null>(null)

  const target = parseTarget(targetKey)
  const accounts = data.accounts.filter((a) => !a.archived)
  const cards = data.cards.filter((c) => c.status !== 'cancelled')

  const raws = useMemo(() => {
    if (!parsed) return []
    if (parsed.format === 'csv' && parsed.csv && mapping) return csvToRaw(parsed.csv.rows, mapping, parsed.csv.hasHeader).transactions
    return parsed.transactions
  }, [parsed, mapping])

  // Reconstrói a prévia quando muda o arquivo, o destino ou a inversão de sinais.
  useEffect(() => {
    if (!target || !raws.length) {
      setRows([])
      return
    }
    const next = buildPreview(getData(), raws, target, { invert })
    setRows(next)
    if (target.kind === 'card') setInvoiceKey(guessInvoiceKey(getData(), target.id, next) ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raws, targetKey, invert])

  async function onFile(file: File) {
    setDone(null)
    if (file.size > MAX_BYTES) return toast.error('Arquivo muito grande (máximo 15 MB).')
    try {
      const text = decodeFile(await file.arrayBuffer())
      const p = parseStatement(text)
      if (!p.transactions.length && p.format === 'ofx') return toast.error('Nenhum lançamento encontrado neste arquivo OFX.')
      setFileName(file.name)
      setParsed(p)
      setMapping(p.csv?.mapping ?? null)
      let key = targetKey
      if (!parseTarget(key)) {
        if (p.kind === 'card' && cards[0]) key = `card:${cards[0].id}`
        else if (accounts[0]) key = `account:${accounts[0].id}`
        else if (cards[0]) key = `card:${cards[0].id}`
        setTargetKey(key)
      }
      const t = parseTarget(key)
      setInvert(t?.kind === 'card' ? guessCardInversion(p.transactions) : false)
      if (!p.transactions.length) toast.info('Não reconheci as colunas automaticamente — ajuste em “Colunas do arquivo”.')
    } catch (err) {
      toast.error('Não foi possível ler o arquivo', { description: err instanceof Error ? err.message : 'Use OFX ou CSV exportado pelo banco.' })
    }
  }

  function changeTarget(key: string) {
    setTargetKey(key)
    const t = parseTarget(key)
    if (parsed) setInvert(t?.kind === 'card' ? guessCardInversion(raws) : false)
  }

  function updateRow(key: string, patch: Partial<PreviewRow>) {
    setRows((list) =>
      list.map((r) => {
        if (r.key !== key) return r
        const next = { ...r, ...patch }
        if (patch.type) {
          const kind = patch.type === 'income' ? 'income' : 'expense'
          if (NEEDS_CATEGORY.includes(patch.type)) {
            const cat = data.categories.find((c) => c.id === next.categoryId)
            if (!cat || cat.kind !== kind) next.categoryId = suggestCategory(getData(), next.description, kind)
          }
          if (patch.type === 'invoice_payment' && !next.payCardId) next.payCardId = cards[0]?.id
          if ((patch.type === 'transfer_in' || patch.type === 'transfer_out') && !next.transferAccountId) next.transferAccountId = accounts.find((a) => a.id !== target?.id)?.id
          if (patch.type !== 'skip' && r.type === 'skip' && next.status !== 'imported') next.selected = true
          if (patch.type === 'skip') next.selected = false
        }
        return next
      }),
    )
  }

  const selectable = rows.filter((r) => r.status !== 'imported' && r.type !== 'skip')
  const selected = rows.filter((r) => r.selected && r.status !== 'imported' && r.type !== 'skip')
  const totals = selected.reduce(
    (acc, r) => {
      if (r.sign > 0) acc.in += r.amount
      else acc.out += r.amount
      return acc
    },
    { in: 0, out: 0 },
  )
  const period = rows.length ? `${formatDate(rows.reduce((a, r) => (r.date < a ? r.date : a), rows[0].date))} a ${formatDate(rows.reduce((a, r) => (r.date > a ? r.date : a), rows[0].date))}` : ''

  function doImport() {
    if (!target || !selected.length) return
    if (selected.some((r) => r.type === 'invoice_payment' && !r.payCardId)) return toast.error('Escolha o cartão de cada pagamento de fatura.')
    const res = commitImport(getData(), rows, target, { invoiceKey: target.kind === 'card' ? invoiceKey || undefined : undefined, createInstallments })
    const inverse = saveMany({ transactions: res.transactions, cardEntries: res.cardEntries, invoicePayments: res.invoicePayments, transfers: res.transfers })
    setDone({ count: res.count, inverse, targetKey })
    setRows(buildPreview(getData(), raws, target, { invert }))
    toast.success(`${res.count} ${res.count === 1 ? 'lançamento importado' : 'lançamentos importados'}`, { action: { label: 'Desfazer', onClick: () => undo(inverse) } })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function reset() {
    setParsed(null)
    setRows([])
    setFileName('')
    setDone(null)
  }

  const targetOptions: Option[] = [
    ...accounts.map((a) => ({ value: `account:${a.id}`, label: a.institution ? `${a.name} · ${a.institution}` : a.name, group: 'Contas (extrato da conta)' })),
    ...cards.map((c) => ({ value: `card:${c.id}`, label: `${c.nickname || c.name}${c.last4 ? ` •••• ${c.last4}` : ''}`, group: 'Cartões (fatura do cartão)' })),
  ]
  const invoiceOptions: Option[] = target?.kind === 'card' && invoiceKey
    ? [-2, -1, 0, 1, 2].map((d) => addMonthKey(invoiceKey, d)).map((k) => ({ value: k, label: `Fatura de ${formatMonth(k, 'long')}` }))
    : []

  // ----- Conferência de saldo (OFX de conta) -----
  const reconcile = (() => {
    if (!done || !parsed?.balance) return null
    const t = parseTarget(done.targetKey)
    if (t?.kind !== 'account') return null
    const prumo = accountBalances(data, parsed.balance.date).get(t.id) ?? 0
    return { bank: parsed.balance.amount, prumo, diff: parsed.balance.amount - prumo, date: parsed.balance.date, accountId: t.id }
  })()

  return (
    <div>
      <PageHeader title="Importar extrato" description="Traga os lançamentos do seu banco com o arquivo do extrato ou da fatura (OFX ou CSV). Tudo é lido aqui mesmo, no seu computador." />

      {done && (
        <Panel className="mb-5 p-5">
          <div className="flex flex-wrap items-start gap-3">
            <CircleCheck className="mt-0.5 size-6 shrink-0 text-good-ink" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold text-fg">
                {done.count} {done.count === 1 ? 'lançamento importado' : 'lançamentos importados'}
              </p>
              <p className="text-[13px] text-fg-3">Eles já aparecem nas movimentações, no saldo e nos relatórios. Importar o mesmo arquivo de novo não duplica nada.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                icon={<RotateCcw className="size-4" />}
                onClick={() => {
                  undo(done.inverse)
                  setDone(null)
                  toast.info('Importação desfeita')
                  if (target) setRows(buildPreview(getData(), raws, target, { invert }))
                }}
              >
                Desfazer importação
              </Button>
              <Link to="/movimentacoes" className="inline-flex h-9 items-center rounded-ctl bg-primary px-3.5 text-sm font-medium text-primary-fg hover:brightness-110">
                Ver movimentações
              </Link>
            </div>
          </div>
          {reconcile && (
            <div className={cn('mt-4 rounded-ctl px-3 py-3 text-[13px]', reconcile.diff === 0 ? 'bg-[color-mix(in_oklab,var(--good)_12%,transparent)]' : 'bg-surface-2')}>
              {reconcile.diff === 0 ? (
                <p className="text-fg-2">
                  <strong className="text-good-ink">Saldo conferido:</strong> o Antiliso bate com o banco ({formatMoney(reconcile.bank)} em {formatDate(reconcile.date)}).
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="min-w-0 flex-1 text-fg-2">
                    O banco informa saldo de <strong className="text-fg">{formatMoney(reconcile.bank)}</strong> em {formatDate(reconcile.date)}; no Antiliso a conta tem <strong className="text-fg">{formatMoney(reconcile.prumo)}</strong> nessa data. A diferença ({formatMoney(reconcile.diff, { signDisplay: 'exceptZero' })}) costuma vir de movimentações antigas que não estão no arquivo.
                  </p>
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => {
                      const acc = getData().accounts.find((a) => a.id === reconcile.accountId)
                      if (!acc) return
                      savedToast('Saldo ajustado para bater com o banco', save('accounts', { ...acc, initialBalance: acc.initialBalance + reconcile.diff }))
                    }}
                  >
                    Ajustar saldo inicial
                  </Button>
                </div>
              )}
            </div>
          )}
        </Panel>
      )}

      {!parsed ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <label
            onDragOver={(e: DragEvent) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e: DragEvent) => {
              e.preventDefault()
              setDragging(false)
              const f = e.dataTransfer.files?.[0]
              if (f) void onFile(f)
            }}
            className={cn(
              'flex min-h-[260px] cursor-pointer flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed p-8 text-center transition-colors',
              dragging ? 'border-primary bg-primary-soft' : 'border-line-strong bg-surface hover:border-primary/60',
            )}
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary-ink">
              <FileUp className="size-7" aria-hidden />
            </span>
            <span className="text-[16px] font-semibold text-fg">Escolha o arquivo do extrato</span>
            <span className="max-w-sm text-[13px] text-fg-3">Arraste aqui ou toque para escolher. Formatos: OFX (recomendado) ou CSV.</span>
            <span className="mt-1 inline-flex h-9 items-center gap-2 rounded-ctl bg-primary px-4 text-sm font-medium text-primary-fg">
              <Upload className="size-4" aria-hidden /> Escolher arquivo
            </span>
            <input
              ref={input}
              type="file"
              accept=".ofx,.qfx,.csv,.txt,application/x-ofx,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void onFile(f)
              }}
            />
          </label>
          <Panel className="space-y-4 p-5">
            <h2 className="text-[15px] font-semibold text-fg">Como baixar o extrato no seu banco</h2>
            <ol className="space-y-2.5 text-[13.5px] text-fg-2">
              {[
                'No app ou site do banco, abra o extrato da conta (ou a fatura do cartão).',
                'Procure “Exportar”, “Baixar” ou “Compartilhar extrato”.',
                'Escolha o formato OFX (ou CSV) e o período desejado.',
                'Salve o arquivo e escolha-o aqui.',
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[12px] font-semibold text-primary-ink">{i + 1}</span>
                  <span className="pt-0.5">{t}</span>
                </li>
              ))}
            </ol>
            <div className="flex items-start gap-2 rounded-ctl bg-surface-2 p-3 text-[12.5px] text-fg-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-good-ink" aria-hidden />
              <p>O arquivo é lido só no seu navegador e não é enviado para lugar nenhum. Nunca digite a senha do banco fora do app oficial do banco.</p>
            </div>
            <div className="flex items-start gap-2 rounded-ctl bg-surface-2 p-3 text-[12.5px] text-fg-3">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>Extrato da conta vai para uma conta; fatura do cartão vai para um cartão. Importe a fatura no cartão para as compras não serem contadas duas vezes.</p>
            </div>
          </Panel>
        </div>
      ) : (
        <>
          <Panel className="mb-4 p-4 md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-fg">{fileName}</p>
                <p className="text-[12.5px] text-fg-3">
                  {parsed.format.toUpperCase()} · {parsed.kind === 'card' ? 'fatura de cartão' : parsed.kind === 'bank' ? 'extrato de conta' : 'extrato'}
                  {parsed.institution ? ` · ${parsed.institution}` : ''} · {rows.length || raws.length} lançamentos{period ? ` · ${period}` : ''}
                </p>
                {parsed.warnings.map((w) => (
                  <p key={w} className="mt-1 text-[12px] text-warn-ink">
                    {w}
                  </p>
                ))}
              </div>
              <Button size="sm" variant="ghost" onClick={reset}>
                Trocar arquivo
              </Button>
            </div>

            {targetOptions.length === 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-ctl bg-surface-2 p-3 text-[13px] text-fg-2">
                Cadastre primeiro a conta ou o cartão que recebe estes lançamentos:
                <Button size="sm" variant="primary" icon={<Landmark className="size-4" />} onClick={() => openSheet({ type: 'account' })}>
                  Nova conta
                </Button>
                <Button size="sm" variant="secondary" icon={<CreditCard className="size-4" />} onClick={() => openSheet({ type: 'card' })}>
                  Novo cartão
                </Button>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Importar para" hint={parsed.kind === 'card' && target?.kind === 'account' ? 'Este arquivo parece uma fatura de cartão.' : undefined}>
                  <Select value={targetKey} onChange={(e) => changeTarget(e.target.value)} options={targetOptions} placeholder="Escolha a conta ou o cartão" />
                </Field>
                {target?.kind === 'card' && invoiceOptions.length > 0 && (
                  <Field label="Esta fatura é de" hint="As compras e parcelas entram nesta fatura.">
                    <Select value={invoiceKey} onChange={(e) => setInvoiceKey(e.target.value)} options={[...invoiceOptions, { value: '', label: 'Pela data de cada compra' }]} />
                  </Field>
                )}
                <div className="flex flex-col justify-end gap-2 pb-1">
                  {target?.kind === 'card' && <Checkbox checked={createInstallments} onChange={setCreateInstallments} label="Criar parcelas restantes (ex.: 3/10 cria até a 10ª)" />}
                  <Checkbox checked={invert} onChange={setInvert} label={target?.kind === 'card' ? 'Inverter sinais (se compras aparecerem como estorno)' : 'Inverter sinais (se entradas aparecerem como saídas)'} />
                </div>
              </div>
            )}

            {parsed.format === 'csv' && parsed.csv && mapping && (
              <details className="mt-4 rounded-ctl border border-line px-3 py-2" open={!raws.length}>
                <summary className="cursor-pointer text-[13px] font-medium text-fg-2">Colunas do arquivo</summary>
                <div className="mt-3 grid grid-cols-1 gap-3 pb-2 sm:grid-cols-3 lg:grid-cols-5">
                  {(
                    [
                      ['date', 'Data'],
                      ['description', 'Descrição'],
                      ['amount', 'Valor'],
                      ['credit', 'Entrada (opcional)'],
                      ['debit', 'Saída (opcional)'],
                    ] as Array<[keyof CsvMapping, string]>
                  ).map(([k, label]) => (
                    <Field key={k} label={label}>
                      <Select
                        value={String(mapping[k])}
                        onChange={(e) => setMapping({ ...mapping, [k]: Number(e.target.value) })}
                        options={[{ value: '-1', label: '—' }, ...parsed.csv!.headers.map((h, i) => ({ value: String(i), label: h || `Coluna ${i + 1}` }))]}
                      />
                    </Field>
                  ))}
                </div>
              </details>
            )}
          </Panel>

          {target && rows.length > 0 && (
            <Panel className="p-2 md:p-3">
              <div className="flex flex-wrap items-center gap-2 px-2 pb-2 pt-1">
                <span className="mr-auto text-[13px] text-fg-3">
                  {selected.length} de {selectable.length} para importar · entradas <Money value={totals.in} className="font-medium text-pos-ink" /> · saídas <Money value={totals.out} className="font-medium text-fg" />
                </span>
                <Button size="sm" variant="ghost" onClick={() => setRows((l) => l.map((r) => (r.status !== 'imported' && r.type !== 'skip' ? { ...r, selected: true } : r)))}>
                  Marcar todos
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRows((l) => l.map((r) => ({ ...r, selected: false })))}>
                  Desmarcar todos
                </Button>
              </div>
              <ul className="divide-y divide-line">
                {rows.map((r) => (
                  <ImportRow key={r.key} r={r} target={target} onChange={(p) => updateRow(r.key, p)} />
                ))}
              </ul>
            </Panel>
          )}

          {target && rows.length > 0 && (
            <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-card border border-line bg-surface/95 p-3 shadow-pop backdrop-blur lg:bottom-4">
              <span className="mr-auto text-[13px] text-fg-3">{selected.length ? `${selected.length} lançamento(s) marcados` : 'Nenhum lançamento marcado'}</span>
              <Button variant="secondary" onClick={reset}>
                Cancelar
              </Button>
              <Button variant="primary" disabled={!selected.length} onClick={doImport}>
                Importar {selected.length || ''}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ImportRow({ r, target, onChange }: { r: PreviewRow; target: ImportTarget; onChange: (p: Partial<PreviewRow>) => void }) {
  const data = useData()
  const types = target.kind === 'account' ? ACCOUNT_ROW_TYPES : CARD_ROW_TYPES
  const kind = r.type === 'income' ? 'income' : 'expense'
  const disabled = r.status === 'imported'
  const amount = (sign: 1 | -1, v: Cents) => `${sign > 0 ? '+' : '−'} ${formatMoney(v)}`
  return (
    <li className={cn('flex flex-col gap-2 px-2 py-3 md:flex-row md:items-center', (disabled || !r.selected) && 'opacity-60')}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
          checked={r.selected && !disabled}
          disabled={disabled || r.type === 'skip'}
          onChange={(e) => onChange({ selected: e.target.checked })}
          aria-label={`Importar ${r.description}`}
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13.5px] font-medium text-fg">{r.description}</span>
            {r.status === 'imported' && <Badge tone="good">Já importado</Badge>}
            {r.status === 'maybe_duplicate' && <Badge tone="warn">Possível duplicado</Badge>}
            {r.installment && (
              <Badge tone="primary">
                Parcela {r.installment.current}/{r.installment.total}
              </Badge>
            )}
          </span>
          <span className="block text-[12px] text-fg-3">{formatDate(r.date)}</span>
          {r.note && (
            <span className="mt-0.5 flex items-start gap-1 text-[12px] text-fg-3">
              {r.status !== 'new' || r.type === 'skip' ? <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-3 shrink-0" aria-hidden />}
              {r.note}
            </span>
          )}
        </span>
        <span className={cn('tnum shrink-0 text-[13.5px] font-semibold', r.sign > 0 ? 'text-pos-ink' : 'text-fg')}>{amount(r.sign, r.amount)}</span>
      </label>
      <div className="grid grid-cols-2 gap-2 pl-7 md:w-[380px] md:shrink-0 md:pl-0">
        <Select
          aria-label="Tipo"
          value={r.type}
          disabled={disabled}
          onChange={(e) => onChange({ type: e.target.value as RowType })}
          options={types.map((t) => ({ value: t, label: ROW_TYPE_LABEL[t] }))}
          className="h-9 text-[13px]"
        />
        {NEEDS_CATEGORY.includes(r.type) ? (
          <Select
            aria-label="Categoria"
            value={r.categoryId}
            disabled={disabled}
            onChange={(e) => onChange({ categoryId: e.target.value })}
            options={data.categories.filter((c) => c.kind === kind && !c.archived).map((c) => ({ value: c.id, label: c.name }))}
            className="h-9 text-[13px]"
          />
        ) : r.type === 'invoice_payment' ? (
          <Select
            aria-label="Cartão pago"
            value={r.payCardId ?? ''}
            disabled={disabled}
            onChange={(e) => onChange({ payCardId: e.target.value })}
            options={data.cards.map((c) => ({ value: c.id, label: c.nickname || c.name }))}
            placeholder="Cartão"
            className="h-9 text-[13px]"
          />
        ) : r.type === 'transfer_in' || r.type === 'transfer_out' ? (
          <Select
            aria-label="Outra conta"
            value={r.transferAccountId ?? ''}
            disabled={disabled}
            onChange={(e) => onChange({ transferAccountId: e.target.value })}
            options={data.accounts.filter((a) => !a.archived && a.id !== target.id).map((a) => ({ value: a.id, label: a.name }))}
            placeholder="Outra conta"
            className="h-9 text-[13px]"
          />
        ) : (
          <span />
        )}
      </div>
    </li>
  )
}

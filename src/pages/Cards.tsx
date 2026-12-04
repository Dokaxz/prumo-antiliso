import { CalendarClock, ChevronLeft, ChevronRight, CreditCard as CardIcon, Ellipsis, Pencil, Plus, Receipt, Repeat, RotateCcw, SlidersHorizontal, Trash2, Upload, Wallet } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { CardVisual } from '@/components/finance/CardVisual'
import { IconTile } from '@/components/icons'
import { Button, IconButton } from '@/components/ui/Button'
import { Amount, Badge, EmptyState, Meter, Money, PageHeader, Panel, PanelHeader } from '@/components/ui/Display'
import { Menu } from '@/components/ui/Menu'
import { planDeleteCard } from '@/data/actions'
import { useFinance } from '@/data/store'
import { useUI } from '@/data/ui'
import { INVOICE_STATUS_LABEL, type Invoice, type InvoiceStatus } from '@/domain/invoices'
import { CARD_BRAND_LABEL, CARD_STATUS_LABEL } from '@/domain/labels'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { addDays, formatDate, formatMonth, relativeDay } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { confirmAndDelete } from '@/features/shared'

const STATUS_TONE: Record<InvoiceStatus, 'neutral' | 'primary' | 'warn' | 'bad' | 'good'> = {
  future: 'neutral',
  open: 'primary',
  closed: 'warn',
  overdue: 'bad',
  paid: 'good',
}

export default function Cards() {
  const data = useData()
  const d = useDerived()
  const today = useToday()
  const navigate = useNavigate()
  const openSheet = useUI((s) => s.openSheet)
  const { cardId } = useParams()
  const [params, setParams] = useSearchParams()

  const ordered = useMemo(() => {
    const rank = { active: 0, blocked: 1, cancelled: 2 } as const
    return [...d.cards].sort((a, b) => rank[a.card.status] - rank[b.card.status])
  }, [d.cards])
  const summary = (cardId && d.cardSummary.get(cardId)) || ordered[0]

  useEffect(() => {
    const compra = params.get('compra')
    if (compra && data.cardEntries.some((e) => e.id === compra)) {
      openSheet({ type: 'cardEntry', id: compra })
      params.delete('compra')
      setParams(params, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  if (!summary) {
    return (
      <div>
        <PageHeader title="Cartões de crédito" />
        <Panel>
          <EmptyState
            icon={<CardIcon />}
            title="Adicione seu primeiro cartão"
            description="Informe limite, dia de fechamento e de vencimento: o Antiliso distribui compras e parcelas nas faturas certas, calcula o limite disponível e avisa antes do vencimento."
            action={
              <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'card' })}>
                Adicionar cartão
              </Button>
            }
          />
        </Panel>
      </div>
    )
  }

  const card = summary.card
  const invKey = params.get('fatura') ?? summary.current.key
  const invIndex = Math.max(0, summary.invoices.findIndex((i) => i.key === invKey))
  const invoice: Invoice = summary.invoices[invIndex] ?? summary.current
  const others = ordered.filter((c) => c.card.id !== card.id)
  const future = summary.invoices.filter((i) => i.status === 'future' && i.pending > 0)
  const futureMax = Math.max(1, ...future.map((i) => i.pending))
  const goInvoice = (key: string) => setParams({ fatura: key }, { replace: true })

  return (
    <div>
      <PageHeader
        title="Cartões de crédito"
        description="Toque em um cartão para ver faturas, limite e parcelas."
        actions={
          <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'card' })}>
            Novo cartão
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        {/* Carteira */}
        <div className="mx-auto w-full max-w-[420px] lg:sticky lg:top-20 lg:mx-0 lg:max-w-none lg:self-start">
          <div className="anim-rise">
            <CardVisual
              appearance={card.appearance}
              brand={card.brand}
              title={card.nickname || card.name}
              subtitle={card.issuer || CARD_BRAND_LABEL[card.brand]}
              last4={card.last4}
              tag={card.status !== 'active' ? CARD_STATUS_LABEL[card.status] : undefined}
              dimmed={card.status === 'cancelled'}
              footerLeft={
                <span>
                  Disponível
                  <br />
                  <Money value={Math.max(0, summary.limitAvailable)} className="text-[4.6cqw] font-semibold" />
                </span>
              }
            />
          </div>
          {others.length > 0 && (
            <div className="mt-5" aria-label="Outros cartões">
              {others.map((c, i) => (
                <div key={c.card.id} className="relative transition-transform duration-300 ease-out-expo hover:-translate-y-3" style={{ marginTop: i === 0 ? 0 : '-50%' }}>
                  <CardVisual
                    appearance={c.card.appearance}
                    brand={c.card.brand}
                    title={c.card.nickname || c.card.name}
                    subtitle={c.card.issuer}
                    last4={c.card.last4}
                    tag={c.card.status !== 'active' ? CARD_STATUS_LABEL[c.card.status] : c.openAmount > 0 ? formatMoney(c.openAmount) : undefined}
                    dimmed={c.card.status === 'cancelled'}
                    onClick={() => navigate(`/cartoes/${c.card.id}`)}
                    ariaLabel={`Abrir cartão ${c.card.nickname || c.card.name}`}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Detalhes */}
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-auto min-w-0">
              <h2 className="truncate text-xl font-semibold tracking-[-0.02em] text-fg">{card.nickname || card.name}</h2>
              <p className="text-[13px] text-fg-3">
                {[card.name !== (card.nickname || card.name) ? card.name : '', card.issuer, CARD_BRAND_LABEL[card.brand], card.last4 ? `•••• ${card.last4}` : ''].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'cardEntry', cardId: card.id })} disabled={card.status === 'cancelled'}>
              Nova compra
            </Button>
            <Button variant="secondary" size="sm" icon={<Wallet className="size-4" />} onClick={() => openSheet({ type: 'invoicePayment', cardId: card.id, invoiceKey: summary.nextToPay?.key })} disabled={!summary.invoices.some((i) => i.pending > 0)}>
              Pagar fatura
            </Button>
            <Menu
              items={[
                { label: 'Editar cartão', icon: <Pencil />, onSelect: () => openSheet({ type: 'card', id: card.id }) },
                { label: 'Compra recorrente', icon: <Repeat />, onSelect: () => openSheet({ type: 'cardEntry', cardId: card.id, entryType: 'recurring' }) },
                { label: 'Registrar estorno', icon: <RotateCcw />, onSelect: () => openSheet({ type: 'cardEntry', cardId: card.id, entryType: 'refund' }) },
                { label: 'Ajuste manual', icon: <SlidersHorizontal />, onSelect: () => openSheet({ type: 'cardEntry', cardId: card.id, entryType: 'adjustment' }) },
                { label: 'Importar fatura (OFX/CSV)', icon: <Upload />, onSelect: () => navigate(`/importar?cartao=${card.id}`) },
                'separator',
                {
                  label: 'Excluir cartão',
                  icon: <Trash2 />,
                  danger: true,
                  onSelect: async () => {
                    const plan = planDeleteCard(data, card.id)
                    if (await confirmAndDelete({ title: `Excluir ${card.nickname || card.name}?`, details: plan.summary, run: () => useFinance.getState().apply(plan.patch), done: 'Cartão excluído' })) navigate('/cartoes')
                  },
                },
              ]}
              trigger={(p) => (
                <IconButton label="Mais ações" variant="secondary" size="sm" {...p}>
                  <Ellipsis className="size-4" />
                </IconButton>
              )}
            />
          </div>

          <Panel className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[12.5px] text-fg-3">Limite disponível</p>
                <Money value={summary.limitAvailable} display className={cn('text-[30px] font-semibold leading-tight tracking-[-0.02em]', summary.limitAvailable < 0 ? 'text-bad-ink' : 'text-fg')} />
              </div>
              <div className="text-right text-[12.5px] text-fg-3">
                Limite total <Money value={card.limit} className="font-medium text-fg" />
              </div>
            </div>
            <Meter value={summary.usage} className="mt-3" label="Uso do limite" />
            <div className="mt-3 grid grid-cols-2 gap-3 text-[12.5px] xl:grid-cols-4">
              <div>
                <p className="text-fg-3">Comprometido</p>
                <Money value={summary.limitUsed} className="font-semibold text-fg" />
              </div>
              <div>
                <p className="text-fg-3">Em faturas abertas</p>
                <Money value={summary.openAmount} className="font-semibold text-fg" />
              </div>
              <div>
                <p className="text-fg-3">Parcelas futuras</p>
                <Money value={summary.futureAmount} className="font-semibold text-fg" />
              </div>
              <div>
                <p className="text-fg-3">Uso do limite</p>
                <p className="font-semibold text-fg">{Math.round(summary.usage * 100)}%</p>
              </div>
            </div>
          </Panel>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['Fechamento', `Dia ${card.closingDay}`, `${formatDate(summary.current.closingDate, 'dayMonthShort')} · ${relativeDay(summary.current.closingDate, today)}`],
                ['Vencimento', `Dia ${card.dueDay}`, formatDate(summary.current.dueDate, 'dayMonthShort')],
                ['Melhor dia de compra', `Dia ${summary.bestDay}`, 'vence só na fatura seguinte'],
              ] as Array<[string, string, string]>
            ).map(([l, v, h]) => (
              <Panel key={l} className="px-4 py-3">
                <p className="text-[12px] text-fg-3">{l}</p>
                <p className="text-[16px] font-semibold text-fg">{v}</p>
                <p className="text-[11.5px] leading-snug text-fg-3">{h}</p>
              </Panel>
            ))}
          </div>

          <Panel>
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <IconButton label="Fatura anterior" size="sm" disabled={invIndex <= 0} onClick={() => goInvoice(summary.invoices[invIndex - 1].key)}>
                <ChevronLeft className="size-4" />
              </IconButton>
              <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto">
                {summary.invoices.map((i) => (
                  <button
                    key={i.key}
                    type="button"
                    onClick={() => goInvoice(i.key)}
                    className={cn(
                      'shrink-0 rounded-full border px-3 py-1 text-[12.5px] font-medium capitalize transition-colors',
                      i.key === invoice.key ? 'border-primary bg-primary-soft text-fg' : 'border-line text-fg-3 hover:text-fg',
                    )}
                  >
                    {formatMonth(i.key, 'short').replace('.', '')}
                    {i.status === 'overdue' && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-bad align-middle" aria-label="vencida" />}
                    {i.status === 'open' && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" aria-label="aberta" />}
                  </button>
                ))}
              </div>
              <IconButton label="Próxima fatura" size="sm" disabled={invIndex >= summary.invoices.length - 1} onClick={() => goInvoice(summary.invoices[invIndex + 1].key)}>
                <ChevronRight className="size-4" />
              </IconButton>
            </div>
            <div className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[16px] font-semibold text-fg">Fatura de {formatMonth(invoice.key, 'long')}</h3>
                    <Badge tone={STATUS_TONE[invoice.status]}>{INVOICE_STATUS_LABEL[invoice.status]}</Badge>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
                    <CalendarClock className="size-3.5" aria-hidden />
                    Compras de {formatDate(invoice.periodStart, 'dayMonthShort')} a {formatDate(addDays(invoice.closingDate, -1), 'dayMonthShort')} · fecha {formatDate(invoice.closingDate)} · vence {formatDate(invoice.dueDate)}
                  </p>
                </div>
                {invoice.pending > 0 && (
                  <Button variant={invoice.status === 'overdue' || invoice.status === 'closed' ? 'primary' : 'soft'} size="sm" onClick={() => openSheet({ type: 'invoicePayment', cardId: card.id, invoiceKey: invoice.key })}>
                    {invoice.status === 'open' || invoice.status === 'future' ? 'Antecipar pagamento' : 'Pagar fatura'}
                  </Button>
                )}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 rounded-ctl bg-surface-2 p-3">
                <div>
                  <p className="text-[12px] text-fg-3">Total</p>
                  <Money value={invoice.total} className="text-[17px] font-semibold text-fg" />
                </div>
                <div>
                  <p className="text-[12px] text-fg-3">Pago</p>
                  <Money value={invoice.paid} className="text-[17px] font-semibold text-pos-ink" />
                </div>
                <div>
                  <p className="text-[12px] text-fg-3">Pendente</p>
                  <Money value={invoice.pending} className={cn('text-[17px] font-semibold', invoice.status === 'overdue' ? 'text-bad-ink' : 'text-fg')} />
                </div>
              </div>

              <div className="mt-4">
                {invoice.items.length === 0 ? (
                  <EmptyState icon={<Receipt />} title="Nenhuma compra nesta fatura" description="Compras feitas neste período e parcelas de compras anteriores aparecem aqui automaticamente." />
                ) : (
                  <ul className="divide-y divide-line">
                    {invoice.items.map((it) => {
                      const cat = d.categoryById.get(it.categoryId)
                      return (
                        <li key={it.id}>
                          <button type="button" onClick={() => openSheet({ type: 'cardEntry', id: it.entryId })} className="flex w-full items-center gap-3 rounded-ctl px-1 py-2.5 text-left hover:bg-surface-2/60">
                            <IconTile name={it.type === 'refund' ? 'rotate-ccw' : it.recurringId ? 'repeat' : cat?.icon} color={it.amount < 0 ? '#1baf7a' : (cat?.color ?? '#8b93a1')} size="sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-medium text-fg">{it.description}</span>
                              <span className="block truncate text-[12px] text-fg-3">
                                {formatDate(it.purchaseDate, 'short')} · {cat?.name ?? 'Sem categoria'}
                                {it.installments > 1 && ` · parcela ${it.installment}/${it.installments}`}
                                {it.type === 'adjustment' && ' · ajuste'}
                              </span>
                            </span>
                            <Amount value={Math.abs(it.amount)} sign={it.amount < 0 ? 1 : -1} className="text-[13.5px]" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {invoice.payments.length > 0 && (
                <div className="mt-5">
                  <h4 className="mb-2 text-[13px] font-semibold text-fg">Pagamentos</h4>
                  <ul className="divide-y divide-line">
                    {invoice.payments.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => openSheet({ type: 'invoicePayment', cardId: card.id, id: p.id })} className="flex w-full items-center justify-between gap-3 rounded-ctl px-1 py-2 text-left hover:bg-surface-2/60">
                          <span className="text-[13px] text-fg-2">
                            {formatDate(p.date)} · {d.accountById.get(p.accountId)?.name ?? 'Conta removida'}
                          </span>
                          <Money value={p.amount} className="tnum text-[13px] font-semibold text-pos-ink" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Panel>

          {future.length > 0 && (
            <Panel>
              <PanelHeader title="Parcelas futuras" description="Valores já comprometidos nas próximas faturas" />
              <ul className="space-y-2.5 p-5">
                {future.map((i) => (
                  <li key={i.key}>
                    <button type="button" className="block w-full text-left" onClick={() => goInvoice(i.key)}>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="capitalize text-fg-2">
                          {formatMonth(i.key, 'long')} · {i.items.filter((x) => x.installments > 1).length} parcela(s)
                        </span>
                        <Money value={i.pending} className="tnum font-medium text-fg" />
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-surface-3">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(i.pending / futureMax) * 100}%` }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  )
}

import { CalendarClock, Info, Trash2, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CardVisual } from '@/components/finance/CardVisual'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormGrid, Input, Select, Switch, Textarea } from '@/components/ui/Field'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ColorPicker } from '@/components/ui/Pickers'
import { Segmented } from '@/components/ui/Segmented'
import { planDeleteCard, remove, save } from '@/data/actions'
import { getData, useFinance } from '@/data/store'
import { useUI, type SheetRequest } from '@/data/ui'
import { CARD_PRESETS } from '@/domain/defaults'
import { closingDateOf, dueDateOf, firstInvoiceKey, INVOICE_STATUS_LABEL, invoiceKeyForDate } from '@/domain/invoices'
import { CARD_BRAND_LABEL, CARD_STATUS_LABEL, FREQUENCY_LABEL } from '@/domain/labels'
import {
  CARD_BRANDS,
  CARD_EFFECTS,
  CARD_STYLES,
  CardEntrySchema,
  CreditCardSchema,
  FREQUENCIES,
  InvoicePaymentSchema,
  RecurringSchema,
  type CardAppearance,
  type CardEntry,
  type CreditCard,
  type Frequency,
  type InvoicePayment,
  type Recurring,
} from '@/domain/model'
import { useDerived, useToday } from '@/hooks/useFinance'
import { addMonthKey, formatDate, formatMonth } from '@/lib/dates'
import { formatMoney, splitInstallments } from '@/lib/money'
import { cn, nowStamp, uid } from '@/lib/utils'
import {
  AccountSelect,
  allTags,
  CardSelect,
  CategorySelect,
  confirmAndDelete,
  DateInput,
  DayInput,
  descriptionMemory,
  Hint,
  savedToast,
  SectionTitle,
  TagsInput,
  validate,
} from './shared'

const STYLE_LABEL: Record<CardAppearance['style'], string> = { gradient: 'Gradiente', solid: 'Sólido', metal: 'Metal', glass: 'Vidro', aurora: 'Aurora' }
const EFFECT_LABEL: Record<CardAppearance['effect'], string> = {
  none: 'Nenhum',
  shine: 'Brilho',
  grain: 'Granulado',
  waves: 'Ondas',
  circles: 'Círculos',
  lines: 'Linhas',
  holo: 'Holográfico',
}
const TEXT_SWATCHES = ['#ffffff', '#f3f4f6', '#e9d8a6', '#0b0d12', '#141821']

/** Editor de aparência dos cartões de crédito. */
export function AppearanceEditor({ value, onChange }: { value: CardAppearance; onChange: (a: CardAppearance) => void }) {
  const set = (p: Partial<CardAppearance>) => onChange({ ...value, ...p })
  return (
    <div className="space-y-4">
      <Field label="Modelos prontos">
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {CARD_PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => onChange({ ...p.appearance })}
              className="w-[86px] shrink-0 text-center"
              aria-label={`Modelo ${p.name}`}
            >
              <CardVisual appearance={p.appearance} brand="other" title="" interactive={false} className="pointer-events-none" />
              <span className="mt-1 block truncate text-[11px] text-fg-3">{p.name}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field label="Estilo">
        <Segmented size="sm" value={value.style} onChange={(s) => set({ style: s })} options={CARD_STYLES.map((s) => ({ value: s, label: STYLE_LABEL[s] }))} className="flex-wrap" />
      </Field>
      <Field label="Cor principal">
        <ColorPicker value={value.color1} onChange={(c) => set({ color1: c })} />
      </Field>
      {value.style !== 'solid' && (
        <Field label="Cor secundária">
          <ColorPicker value={value.color2} onChange={(c) => set({ color2: c })} />
        </Field>
      )}
      {value.style !== 'solid' && (
        <Field label={`Direção do degradê · ${value.angle}°`}>
          <input type="range" min={0} max={360} step={5} value={value.angle} onChange={(e) => set({ angle: Number(e.target.value) })} className="w-full accent-[var(--primary)]" />
        </Field>
      )}
      <Field label="Cor do texto">
        <ColorPicker value={value.textColor} onChange={(c) => set({ textColor: c })} swatches={TEXT_SWATCHES} />
      </Field>
      <Field label="Efeito visual">
        <Select value={value.effect} onChange={(e) => set({ effect: e.target.value as CardAppearance['effect'] })} options={CARD_EFFECTS.map((x) => ({ value: x, label: EFFECT_LABEL[x] }))} />
      </Field>
      <Switch checked={value.showChip} onChange={(v) => set({ showChip: v })} label="Mostrar chip" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Cadastro de cartão
// ---------------------------------------------------------------------------

export function CardSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'card' }>; onClose: () => void }) {
  const today = useToday()
  const existing = req.id ? getData().cards.find((c) => c.id === req.id) : undefined
  const [form, setForm] = useState<CreditCard>(
    () =>
      existing ?? {
        id: uid(),
        name: '',
        nickname: '',
        issuer: '',
        brand: 'visa',
        limit: 0,
        closingDay: 3,
        dueDay: 10,
        status: 'active',
        appearance: { ...CARD_PRESETS[0].appearance },
        paymentAccountId: getData().accounts.find((a) => !a.archived && a.type === 'checking')?.id,
        createdAt: nowStamp(),
      },
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<CreditCard>) => setForm((f) => ({ ...f, ...p }))
  const exampleKey = invoiceKeyForDate(form, today)

  function submit() {
    const candidate = { ...form, name: form.name.trim(), nickname: form.nickname?.trim() || undefined, issuer: form.issuer.trim(), last4: form.last4?.trim() || undefined }
    const errs: Record<string, string> = {}
    if (!candidate.name) errs.name = 'Dê um nome ao cartão'
    if (candidate.last4 && !/^\d{4}$/.test(candidate.last4)) errs.last4 = 'Use exatamente 4 números'
    if (Object.keys(errs).length) return setErrors(errs)
    const v = validate(CreditCardSchema, candidate)
    if (!v.ok) return setErrors(v.errors)
    savedToast(existing ? 'Cartão atualizado' : 'Cartão adicionado', save('cards', v.data))
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar cartão' : 'Novo cartão de crédito'}
      size="lg"
      footer={
        <>
          {existing && (
            <Button
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              className="mr-auto text-bad-ink hover:text-bad-ink"
              onClick={async () => {
                const plan = planDeleteCard(getData(), existing.id)
                if (await confirmAndDelete({ title: `Excluir ${existing.nickname || existing.name}?`, details: plan.summary, message: 'O cartão e tudo vinculado a ele serão excluídos. Você pode desfazer logo em seguida.', run: () => useFinance.getState().apply(plan.patch), done: 'Cartão excluído' }))
                  onClose()
              }}
            >
              Excluir
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
            Salvar cartão
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 md:sticky md:top-0 md:self-start">
          <CardVisual
            appearance={form.appearance}
            brand={form.brand}
            title={form.nickname || form.name || 'Nome do cartão'}
            subtitle={form.issuer || 'Banco'}
            last4={form.last4}
            tag={form.status !== 'active' ? CARD_STATUS_LABEL[form.status] : undefined}
            footerLeft={<>Limite {formatMoney(form.limit)}</>}
          />
          <p className="mt-3 text-center text-xs text-fg-3">Prévia em tempo real</p>
          <div className="mt-4 space-y-2 rounded-ctl bg-surface-2 p-3 text-[12.5px] text-fg-2">
            <p>
              <strong className="font-semibold text-fg">Melhor dia de compra: dia {form.closingDay}.</strong> Compras a partir do fechamento só vencem na fatura seguinte.
            </p>
            <p>
              Uma compra hoje entra na fatura de <strong className="font-semibold text-fg">{formatMonth(exampleKey, 'long')}</strong>, que fecha em {formatDate(closingDateOf(form, exampleKey))} e vence em {formatDate(dueDateOf(form, exampleKey))}.
            </p>
          </div>
        </div>
        <div className="min-w-0 space-y-4">
          <FormGrid>
            <Field label="Nome do cartão" error={errors.name}>
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Platinum" maxLength={40} autoFocus={!existing} />
            </Field>
            <Field label="Apelido" optional>
              <Input value={form.nickname ?? ''} onChange={(e) => set({ nickname: e.target.value })} placeholder="Ex.: Cartão do dia a dia" maxLength={30} />
            </Field>
            <Field label="Banco ou instituição">
              <Input value={form.issuer} onChange={(e) => set({ issuer: e.target.value })} placeholder="Ex.: Banco Horizonte" maxLength={40} />
            </Field>
            <Field label="Bandeira">
              <Select value={form.brand} onChange={(e) => set({ brand: e.target.value as CreditCard['brand'] })} options={CARD_BRANDS.map((b) => ({ value: b, label: CARD_BRAND_LABEL[b] }))} />
            </Field>
            <Field label="Limite total" error={errors.limit}>
              <MoneyInput value={form.limit} onChange={(v) => set({ limit: v })} />
            </Field>
            <Field label="Últimos 4 dígitos" optional error={errors.last4}>
              <Input value={form.last4 ?? ''} onChange={(e) => set({ last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="0000" />
            </Field>
            <Field label="Dia de fechamento" hint="Quando a fatura fecha">
              <DayInput value={form.closingDay} onChange={(d) => set({ closingDay: d })} />
            </Field>
            <Field label="Dia de vencimento">
              <DayInput value={form.dueDay} onChange={(d) => set({ dueDay: d })} />
            </Field>
            <Field label="Pagar fatura com" optional>
              <AccountSelect value={form.paymentAccountId ?? ''} onChange={(id) => set({ paymentAccountId: id || undefined })} allowNone="Escolher na hora" />
            </Field>
            <Field label="Situação">
              <Select value={form.status} onChange={(e) => set({ status: e.target.value as CreditCard['status'] })} options={(['active', 'blocked', 'cancelled'] as const).map((s) => ({ value: s, label: CARD_STATUS_LABEL[s] }))} />
            </Field>
          </FormGrid>
          <Field label="Observações" optional>
            <Textarea value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} maxLength={300} />
          </Field>
          <SectionTitle>Aparência</SectionTitle>
          <AppearanceEditor value={form.appearance} onChange={(a) => set({ appearance: a })} />
        </div>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Lançamento no cartão
// ---------------------------------------------------------------------------

type EntryKind = 'purchase' | 'refund' | 'adjustment' | 'recurring'

export function CardEntrySheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'cardEntry' }>; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const data = getData()
  const source = useMemo(() => {
    const id = req.id ?? req.duplicateOf
    return id ? data.cardEntries.find((e) => e.id === id) : undefined
  }, [req.id, req.duplicateOf, data.cardEntries])
  const isEdit = !!req.id && !!source
  const refundOf = req.refundOf ? data.cardEntries.find((e) => e.id === req.refundOf) : undefined
  const firstCard = data.cards.find((c) => c.status === 'active')?.id ?? data.cards[0]?.id ?? ''

  const [kind, setKind] = useState<EntryKind>(source?.type ?? (refundOf ? 'refund' : (req.entryType ?? 'purchase')))
  const [cardId, setCardId] = useState(source?.cardId ?? refundOf?.cardId ?? req.cardId ?? firstCard)
  const [amount, setAmount] = useState(source?.amount ?? req.draft?.amount ?? 0)
  const [description, setDescription] = useState(source?.description ?? (refundOf ? `Estorno · ${refundOf.description}` : (req.draft?.description ?? '')))
  const [date, setDate] = useState(req.duplicateOf ? today : (source?.date ?? req.draft?.date ?? today))
  const [categoryId, setCategoryId] = useState(source?.categoryId ?? refundOf?.categoryId ?? '')
  const [catTouched, setCatTouched] = useState(!!source || !!refundOf)
  const [installments, setInstallments] = useState(source?.installments ?? 1)
  const [direction, setDirection] = useState<'debit' | 'credit'>(source?.adjustment ?? 'debit')
  const [override, setOverride] = useState(source?.invoiceOverride ?? '')
  const [frequency, setFrequency] = useState<Frequency>('monthly')
  const [notes, setNotes] = useState(source?.notes ?? req.draft?.notes ?? '')
  const [tags, setTags] = useState<string[]>(source?.tags ?? req.draft?.tags ?? [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const memory = useMemo(() => descriptionMemory('card'), [])

  const card = derived.cardById.get(cardId)
  const summary = derived.cardSummary.get(cardId)
  const autoKey = card ? invoiceKeyForDate(card, date) : ''
  const firstKey = card ? firstInvoiceKey(card, { date, invoiceOverride: override || undefined }) : ''
  const parts = kind === 'purchase' ? splitInstallments(amount, installments) : []
  const availableAfter = summary ? summary.limitAvailable + (isEdit && source?.cardId === cardId ? source.amount : 0) - (kind === 'refund' || (kind === 'adjustment' && direction === 'credit') ? -amount : amount) : 0
  const periodStart = card && autoKey ? closingDateOf(card, addMonthKey(autoKey, -1)) : ''

  function submit() {
    const errs: Record<string, string> = {}
    if (!cardId) errs.cardId = 'Escolha o cartão'
    if (amount <= 0) errs.amount = 'Informe um valor maior que zero'
    if (!description.trim()) errs.description = 'Descreva o lançamento'
    if (!categoryId && kind !== 'adjustment') errs.categoryId = 'Escolha a categoria'
    if (Object.keys(errs).length) return setErrors(errs)
    const cat = categoryId || data.categories.find((c) => c.kind === 'expense' && c.name === 'Tarifas e encargos')?.id || data.categories.find((c) => c.kind === 'expense')!.id

    if (kind === 'recurring') {
      const rec: Recurring = {
        id: uid(),
        name: description.trim(),
        kind: 'subscription',
        amount,
        frequency,
        startDate: date,
        nextDate: date,
        source: { kind: 'card', cardId },
        categoryId: cat,
        autoPost: true,
        alertDays: 3,
        active: true,
        color: data.categories.find((c) => c.id === cat)?.color ?? '#2F6BFF',
        icon: 'repeat',
        notes: notes.trim() || undefined,
        createdAt: nowStamp(),
      }
      const v = validate(RecurringSchema, rec)
      if (!v.ok) return setErrors(v.errors)
      const inv = save('recurrings', v.data)
      const n = useFinance.getState().runAutomations(today)
      savedToast('Compra recorrente criada', inv, n ? `${n} cobrança(s) já lançada(s) no cartão. As próximas entram sozinhas.` : 'As cobranças entram sozinhas na fatura em cada vencimento.')
      return onClose()
    }

    const entry: CardEntry = {
      id: isEdit ? source!.id : uid(),
      cardId,
      type: kind,
      description: description.trim(),
      amount,
      date,
      categoryId: cat,
      installments: kind === 'purchase' ? installments : 1,
      adjustment: kind === 'adjustment' ? direction : undefined,
      invoiceOverride: override || undefined,
      notes: notes.trim() || undefined,
      tags,
      recurringId: isEdit ? source!.recurringId : undefined,
      refundOf: kind === 'refund' ? (source?.refundOf ?? refundOf?.id) : undefined,
      createdAt: isEdit ? source!.createdAt : nowStamp(),
    }
    const v = validate(CardEntrySchema, entry)
    if (!v.ok) return setErrors(v.errors)
    const label = kind === 'refund' ? 'Estorno registrado' : kind === 'adjustment' ? 'Ajuste registrado' : installments > 1 ? `Compra em ${installments}x registrada` : 'Compra registrada'
    savedToast(isEdit ? 'Lançamento atualizado' : label, save('cardEntries', v.data), `Fatura de ${formatMonth(firstKey, 'long')}`)
    onClose()
  }

  const overrideOptions = autoKey
    ? [{ value: '', label: `Automática · ${formatMonth(autoKey, 'long')}` }, ...[-1, 1, 2].map((d) => addMonthKey(autoKey, d)).map((k) => ({ value: k, label: formatMonth(k, 'long') }))]
    : []

  return (
    <Dialog
      open
      onClose={onClose}
      title={isEdit ? 'Editar lançamento do cartão' : kind === 'refund' ? 'Novo estorno' : kind === 'adjustment' ? 'Ajuste manual' : 'Nova compra no cartão'}
      description={isEdit && source?.recurringId ? 'Cobrança gerada por uma assinatura' : undefined}
      footer={
        <>
          {isEdit && (
            <Button
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              className="mr-auto text-bad-ink hover:text-bad-ink"
              onClick={async () => {
                const msg = source!.installments > 1 ? `Todas as ${source!.installments} parcelas serão removidas das faturas.` : undefined
                if (await confirmAndDelete({ title: 'Excluir lançamento?', message: msg, run: () => remove('cardEntries', [source!.id]), done: 'Lançamento excluído' })) onClose()
              }}
            >
              Excluir
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!isEdit && (
          <Segmented
            block
            size="sm"
            label="Tipo de lançamento"
            value={kind}
            onChange={(k) => {
              setKind(k)
              if (k !== 'purchase') setInstallments(1)
            }}
            options={[
              { value: 'purchase', label: 'Compra' },
              { value: 'recurring', label: 'Recorrente' },
              { value: 'refund', label: 'Estorno' },
              { value: 'adjustment', label: 'Ajuste' },
            ]}
          />
        )}
        <Field label="Cartão" error={errors.cardId}>
          <CardSelect value={cardId} onChange={setCardId} />
        </Field>
        <Field label={kind === 'purchase' && installments > 1 ? 'Valor total da compra' : 'Valor'} error={errors.amount}>
          <MoneyInput value={amount} onChange={setAmount} size="lg" autoFocus={!isEdit} />
        </Field>
        {kind === 'purchase' && (
          <Field label="Parcelas">
            <Select
              value={String(installments)}
              onChange={(e) => setInstallments(Number(e.target.value))}
              options={Array.from({ length: 24 }, (_, i) => i + 1).map((n) => ({
                value: String(n),
                label: n === 1 ? 'À vista (1x)' : `${n}x de ${formatMoney(splitInstallments(amount, n)[n - 1])}${splitInstallments(amount, n)[0] !== splitInstallments(amount, n)[n - 1] ? ' (1ª: ' + formatMoney(splitInstallments(amount, n)[0]) + ')' : ''}`,
              }))}
            />
          </Field>
        )}
        {kind === 'adjustment' && (
          <Field label="Tipo de ajuste" hint="Débito aumenta a fatura (juros, IOF, tarifas); crédito reduz (bônus, cashback, correção).">
            <Segmented
              block
              value={direction}
              onChange={setDirection}
              options={[
                { value: 'debit', label: 'Débito (+)' },
                { value: 'credit', label: 'Crédito (−)' },
              ]}
            />
          </Field>
        )}
        {kind === 'recurring' && (
          <Field label="Frequência" hint="Cria uma assinatura: cada cobrança entra sozinha na fatura certa.">
            <Select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} options={FREQUENCIES.map((f) => ({ value: f, label: FREQUENCY_LABEL[f] }))} />
          </Field>
        )}
        <Field label="Descrição" error={errors.description}>
          <Input
            value={description}
            list="card-desc"
            onChange={(e) => {
              setDescription(e.target.value)
              if (!catTouched) {
                const c = memory.categoryFor(e.target.value)
                if (c) setCategoryId(c)
              }
            }}
            placeholder={kind === 'recurring' ? 'Ex.: Streaming' : 'Ex.: Loja de eletrônicos'}
            maxLength={120}
          />
          <datalist id="card-desc">
            {memory.names.slice(0, 40).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        <FormGrid>
          <Field label={kind === 'recurring' ? 'Primeira cobrança' : kind === 'purchase' ? 'Data da compra' : 'Data'}>
            <DateInput value={date} onChange={setDate} />
          </Field>
          <Field label="Categoria" error={errors.categoryId} optional={kind === 'adjustment'}>
            <CategorySelect
              kind="expense"
              value={categoryId}
              onChange={(id) => {
                setCategoryId(id)
                setCatTouched(true)
              }}
            />
          </Field>
        </FormGrid>
        {card && kind !== 'recurring' && (
          <div className="space-y-2 rounded-ctl border border-line p-3">
            <div className="flex items-start gap-2 text-[12.5px] text-fg-2">
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary-ink" aria-hidden />
              <p>
                {installments > 1 ? '1ª parcela na fatura de ' : 'Entra na fatura de '}
                <strong className="font-semibold text-fg">{formatMonth(firstKey, 'long')}</strong> · fecha {formatDate(closingDateOf(card, firstKey))}, vence {formatDate(dueDateOf(card, firstKey))}.
                {!override && (
                  <span className="block text-fg-3">
                    {date === periodStart
                      ? 'Compra no dia do fechamento: já fica para a fatura seguinte (melhor dia de compra).'
                      : `Feita após o fechamento de ${formatDate(periodStart)} e antes do próximo, em ${formatDate(closingDateOf(card, autoKey))}.`}
                  </span>
                )}
              </p>
            </div>
            {kind === 'purchase' && installments > 1 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto pt-1">
                {parts.map((p, i) => (
                  <span key={i} className="shrink-0 rounded-[8px] bg-surface-2 px-2 py-1 text-[11.5px] text-fg-2">
                    <span className="text-fg-3">{formatMonth(addMonthKey(firstKey, i), 'short').replace('.', '')}</span> <span className="tnum font-medium text-fg">{formatMoney(p)}</span>
                  </span>
                ))}
              </div>
            )}
            <Field label="Lançar na fatura">
              <Select value={override} onChange={(e) => setOverride(e.target.value)} options={overrideOptions} />
            </Field>
          </div>
        )}
        {card && kind === 'purchase' && availableAfter < 0 && (
          <Hint tone="warn" icon={<TriangleAlert />}>
            Esta compra ultrapassa o limite disponível do cartão em {formatMoney(-availableAfter)}.
          </Hint>
        )}
        <FormGrid>
          <Field label="Tags" optional>
            <TagsInput value={tags} onChange={setTags} suggestions={allTags()} />
          </Field>
          <Field label="Observações" optional>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          </Field>
        </FormGrid>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Pagamento de fatura
// ---------------------------------------------------------------------------

export function InvoicePaymentSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'invoicePayment' }>; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const summary = derived.cardSummary.get(req.cardId)
  const existing = req.id ? getData().invoicePayments.find((p) => p.id === req.id) : undefined
  const payable = (summary?.invoices ?? []).filter((i) => i.pending > 0 || i.key === existing?.invoiceKey)
  const initialKey = existing?.invoiceKey ?? req.invoiceKey ?? summary?.nextToPay?.key ?? payable[0]?.key ?? ''
  const [invoiceKey, setInvoiceKey] = useState(initialKey)
  const inv = summary?.invoices.find((i) => i.key === invoiceKey)
  const maxPay = (inv?.pending ?? 0) + (existing?.amount ?? 0)
  const [amount, setAmount] = useState(existing?.amount ?? inv?.pending ?? 0)
  const [accountId, setAccountId] = useState(existing?.accountId ?? summary?.card.paymentAccountId ?? getData().accounts.find((a) => !a.archived)?.id ?? '')
  const [date, setDate] = useState(existing?.date ?? today)
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const openSheet = useUI((s) => s.openSheet)

  if (!summary) return null
  const balance = derived.balances.get(accountId) ?? 0

  function submit() {
    const errs: Record<string, string> = {}
    if (!invoiceKey) errs.invoiceKey = 'Escolha a fatura'
    if (amount <= 0) errs.amount = 'Informe o valor pago'
    else if (amount > maxPay) errs.amount = `O valor pendente desta fatura é ${formatMoney(maxPay)}`
    if (!accountId) errs.accountId = 'Escolha de qual conta saiu o dinheiro'
    if (Object.keys(errs).length) return setErrors(errs)
    const p: InvoicePayment = { id: existing?.id ?? uid(), cardId: req.cardId, invoiceKey, amount, date, accountId, notes: notes.trim() || undefined, createdAt: existing?.createdAt ?? nowStamp() }
    const v = validate(InvoicePaymentSchema, p)
    if (!v.ok) return setErrors(v.errors)
    const advance = inv && (inv.status === 'open' || inv.status === 'future')
    savedToast(existing ? 'Pagamento atualizado' : advance ? 'Pagamento antecipado registrado' : 'Fatura paga', save('invoicePayments', v.data), 'O limite foi liberado. O pagamento não conta como despesa.')
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar pagamento' : 'Pagar fatura'}
      description={`${summary.card.nickname || summary.card.name}${summary.card.last4 ? ` •••• ${summary.card.last4}` : ''}`}
      footer={
        <>
          {existing && (
            <Button
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              className="mr-auto text-bad-ink hover:text-bad-ink"
              onClick={async () => {
                if (await confirmAndDelete({ title: 'Excluir pagamento?', message: 'A fatura volta a ficar pendente e o valor retorna à conta.', run: () => remove('invoicePayments', [existing.id]), done: 'Pagamento excluído' })) onClose()
              }}
            >
              Excluir
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} disabled={!payable.length}>
            Confirmar pagamento
          </Button>
        </>
      }
    >
      {!payable.length ? (
        <div className="py-6 text-center text-sm text-fg-3">Não há faturas com valor pendente neste cartão.</div>
      ) : (
        <div className="min-w-0 space-y-4">
          <Field label="Fatura" error={errors.invoiceKey}>
            <Select
              value={invoiceKey}
              onChange={(e) => {
                setInvoiceKey(e.target.value)
                const next = summary.invoices.find((i) => i.key === e.target.value)
                setAmount(next?.pending ?? 0)
              }}
              options={payable.map((i) => ({
                value: i.key,
                label: `${formatMonth(i.key, 'title')} · ${INVOICE_STATUS_LABEL[i.status].toLowerCase()} · vence ${formatDate(i.dueDate, 'short')} · ${formatMoney(i.pending)}`,
              }))}
            />
          </Field>
          <Field label="Valor pago" error={errors.amount}>
            <MoneyInput value={amount} onChange={setAmount} size="lg" />
          </Field>
          {inv && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={amount === maxPay ? 'soft' : 'secondary'} onClick={() => setAmount(maxPay)}>
                Total {formatMoney(maxPay)}
              </Button>
              {maxPay > 1000 && (
                <Button size="sm" variant="secondary" onClick={() => setAmount(Math.round(maxPay * 0.15))}>
                  Mínimo (15%) {formatMoney(Math.round(maxPay * 0.15))}
                </Button>
              )}
            </div>
          )}
          <FormGrid>
            <Field label="Pago com a conta" error={errors.accountId} hint={accountId ? `Saldo após o pagamento: ${formatMoney(balance - amount + (existing && existing.accountId === accountId ? existing.amount : 0))}` : undefined}>
              <AccountSelect value={accountId} onChange={setAccountId} />
            </Field>
            <Field label="Data do pagamento">
              <DateInput value={date} onChange={setDate} />
            </Field>
          </FormGrid>
          {inv && (inv.status === 'open' || inv.status === 'future') && (
            <Hint tone="primary" icon={<Info />}>
              Esta fatura ainda não fechou: o valor é registrado como <strong>pagamento antecipado</strong> e libera o limite agora.
            </Hint>
          )}
          {amount > 0 && amount < maxPay && (
            <Hint tone="warn" icon={<TriangleAlert />}>
              Pagamento parcial: {formatMoney(maxPay - amount)} continuarão pendentes nesta fatura. Juros do rotativo não são calculados automaticamente — registre-os como <button type="button" className="font-semibold underline" onClick={() => openSheet({ type: 'cardEntry', cardId: req.cardId, entryType: 'adjustment' })}>ajuste</button> quando vierem.
            </Hint>
          )}
          <Field label="Observações" optional>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} />
          </Field>
          <p className={cn('text-xs text-fg-3')}>O pagamento sai do saldo da conta e libera o limite, sem duplicar despesas: as compras já foram contabilizadas.</p>
        </div>
      )}
    </Dialog>
  )
}

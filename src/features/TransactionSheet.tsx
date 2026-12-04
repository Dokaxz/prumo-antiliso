import { ArrowRight, Copy, CreditCard, Landmark, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormGrid, Input, Select, Textarea } from '@/components/ui/Field'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { Segmented } from '@/components/ui/Segmented'
import { remove, save } from '@/data/actions'
import { getData } from '@/data/store'
import { useUI, type SheetRequest } from '@/data/ui'
import { PAYMENT_METHOD_LABEL } from '@/domain/labels'
import { PAYMENT_METHODS, TransactionSchema, TransferSchema, type Transaction, type Transfer } from '@/domain/model'
import { useDerived, useToday } from '@/hooks/useFinance'
import { formatMoney } from '@/lib/money'
import { nowStamp, uid } from '@/lib/utils'
import {
  AccountSelect,
  allTags,
  AttachmentsField,
  CategorySelect,
  confirmAndDelete,
  DateInput,
  descriptionMemory,
  Hint,
  savedToast,
  TagsInput,
  validate,
} from './shared'

type Req = Extract<SheetRequest, { type: 'transaction' }>

export function TransactionSheet({ req, onClose }: { req: Req; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const openSheet = useUI((s) => s.openSheet)
  const existing = useMemo(() => {
    const id = req.id ?? req.duplicateOf
    return id ? getData().transactions.find((t) => t.id === id) : undefined
  }, [req.id, req.duplicateOf])
  const isEdit = !!req.id && !!existing
  const firstAccount = getData().accounts.find((a) => !a.archived)?.id ?? ''
  const defaultCat = (type: 'income' | 'expense') => getData().categories.find((c) => c.kind === type && !c.archived)?.id ?? ''

  const [type, setType] = useState<'income' | 'expense'>(existing?.type ?? req.txType ?? 'expense')
  const [amount, setAmount] = useState(existing?.amount ?? req.draft?.amount ?? 0)
  const [description, setDescription] = useState(existing?.description ?? req.draft?.description ?? '')
  const [date, setDate] = useState(req.duplicateOf ? today : (existing?.date ?? req.draft?.date ?? req.date ?? today))
  const [status, setStatus] = useState<'paid' | 'pending'>(req.duplicateOf ? 'paid' : (existing?.status ?? 'paid'))
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? '')
  const [catTouched, setCatTouched] = useState(!!existing)
  const [accountId, setAccountId] = useState(existing?.accountId ?? req.accountId ?? firstAccount)
  const [paymentMethod, setPaymentMethod] = useState<Transaction['paymentMethod']>(existing?.paymentMethod ?? 'pix')
  const [tags, setTags] = useState<string[]>(existing?.tags ?? req.draft?.tags ?? [])
  const [notes, setNotes] = useState(existing?.notes ?? req.draft?.notes ?? '')
  const [attachments, setAttachments] = useState(req.duplicateOf ? [] : (existing?.attachments ?? []))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const memory = useMemo(() => descriptionMemory(type), [type])

  const balance = accountId ? (derived.balances.get(accountId) ?? 0) : 0
  const willGoNegative = type === 'expense' && status === 'paid' && date <= today && balance - (isEdit && existing?.status === 'paid' && existing.accountId === accountId ? 0 : amount) < 0

  function changeType(t: 'income' | 'expense') {
    setType(t)
    if (!catTouched || getData().categories.find((c) => c.id === categoryId)?.kind !== t) setCategoryId('')
  }

  function onDescription(v: string) {
    setDescription(v)
    if (!catTouched) {
      const c = memory.categoryFor(v)
      if (c) setCategoryId(c)
    }
  }

  function switchToCard() {
    const draft = { description, amount, date, notes, tags }
    if (!getData().cards.length) return openSheet({ type: 'card' })
    openSheet({ type: 'cardEntry', draft })
  }

  function submit(another = false) {
    const candidate: Transaction = {
      id: isEdit ? existing!.id : uid(),
      type,
      description: description.trim(),
      amount,
      date,
      categoryId: categoryId || defaultCat(type),
      accountId,
      paymentMethod,
      status,
      notes: notes.trim() || undefined,
      tags,
      attachments,
      recurringId: isEdit ? existing!.recurringId : undefined,
      createdAt: isEdit ? existing!.createdAt : nowStamp(),
    }
    const errs: Record<string, string> = {}
    if (amount <= 0) errs.amount = 'Informe um valor maior que zero'
    if (!candidate.description) errs.description = 'Dê um nome à movimentação'
    if (!accountId) errs.accountId = 'Escolha a conta'
    if (Object.keys(errs).length) return setErrors(errs)
    const v = validate(TransactionSchema, candidate)
    if (!v.ok) return setErrors(v.errors)
    const inverse = save('transactions', v.data)
    savedToast(isEdit ? 'Movimentação atualizada' : type === 'income' ? 'Receita registrada' : 'Despesa registrada', inverse, status === 'pending' ? 'Pendente — não afeta o saldo até ser marcada como paga.' : undefined)
    if (another) {
      setAmount(0)
      setDescription('')
      setNotes('')
      setAttachments([])
      setCatTouched(false)
      setErrors({})
    } else onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={isEdit ? 'Editar movimentação' : req.duplicateOf ? 'Duplicar movimentação' : type === 'income' ? 'Nova receita' : 'Nova despesa'}
      description={isEdit && existing?.recurringId ? 'Gerada por uma recorrência' : undefined}
      footer={
        <>
          {isEdit && (
            <>
              <Button
                variant="ghost"
                icon={<Trash2 className="size-4" />}
                className="mr-auto text-bad-ink hover:text-bad-ink"
                onClick={async () => {
                  const ok = await confirmAndDelete({ title: 'Excluir movimentação?', run: () => remove('transactions', [existing!.id]), done: 'Movimentação excluída' })
                  if (ok) onClose()
                }}
              >
                <span className="hidden sm:inline">Excluir</span>
              </Button>
              <Button variant="ghost" icon={<Copy className="size-4" />} onClick={() => openSheet({ type: 'transaction', duplicateOf: existing!.id })}>
                <span className="hidden sm:inline">Duplicar</span>
              </Button>
            </>
          )}
          {!isEdit && (
            <Button variant="ghost" className="mr-auto max-sm:hidden" onClick={() => submit(true)}>
              Salvar e adicionar outra
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => submit()}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Segmented
          block
          label="Tipo"
          value={type}
          onChange={changeType}
          options={[
            { value: 'expense', label: 'Despesa' },
            { value: 'income', label: 'Receita' },
          ]}
        />
        {!isEdit && type === 'expense' && (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-fg-3">
            <span>Pagar com:</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-medium text-primary-ink">
              <Landmark className="size-3.5" aria-hidden /> Conta ou dinheiro
            </span>
            <button type="button" onClick={switchToCard} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 font-medium text-fg-2 hover:border-line-strong hover:text-fg">
              <CreditCard className="size-3.5" aria-hidden /> Cartão de crédito
            </button>
          </div>
        )}
        <Field label="Valor" error={errors.amount}>
          <MoneyInput value={amount} onChange={setAmount} size="lg" autoFocus={!isEdit} />
        </Field>
        <Field label="Nome" error={errors.description}>
          <Input value={description} onChange={(e) => onDescription(e.target.value)} placeholder={type === 'income' ? 'Ex.: Salário de novembro' : 'Ex.: Mercado, conta de luz'} list="tx-desc" maxLength={120} />
          <datalist id="tx-desc">
            {memory.names.slice(0, 40).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        <FormGrid>
          <Field label="Data" error={errors.date}>
            <DateInput value={date} onChange={setDate} />
          </Field>
          <Field label="Situação">
            <Segmented
              block
              value={status}
              onChange={setStatus}
              options={[
                { value: 'paid', label: type === 'income' ? 'Recebida' : 'Paga' },
                { value: 'pending', label: type === 'income' ? 'A receber' : 'A pagar' },
              ]}
            />
          </Field>
          <Field label="Categoria" error={errors.categoryId}>
            <CategorySelect
              kind={type}
              value={categoryId}
              onChange={(id) => {
                setCategoryId(id)
                setCatTouched(true)
              }}
            />
          </Field>
          <Field label={type === 'income' ? 'Recebido em' : 'Conta'} error={errors.accountId}>
            <AccountSelect value={accountId} onChange={setAccountId} />
          </Field>
          <Field label="Forma de pagamento">
            <Select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as Transaction['paymentMethod'])}
              options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))}
            />
          </Field>
          <Field label="Tags" optional>
            <TagsInput value={tags} onChange={setTags} suggestions={allTags()} />
          </Field>
        </FormGrid>
        {willGoNegative && accountId && (
          <Hint tone="warn">
            O saldo de {derived.accountById.get(accountId)?.name} ficará negativo ({formatMoney(balance - amount)}).
          </Hint>
        )}
        <Field label="Observações" optional>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />
        </Field>
        <Field label="Anexos" optional hint="Imagens ou PDF de até 5 MB, guardados com seus dados.">
          <AttachmentsField value={attachments} onChange={setAttachments} />
        </Field>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  )
}

type TransferReq = Extract<SheetRequest, { type: 'transfer' }>

export function TransferSheet({ req, onClose }: { req: TransferReq; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const existing = req.id ? getData().transfers.find((t) => t.id === req.id) : undefined
  const accounts = getData().accounts.filter((a) => !a.archived)
  const [from, setFrom] = useState(existing?.fromAccountId ?? req.fromAccountId ?? accounts[0]?.id ?? '')
  const [to, setTo] = useState(existing?.toAccountId ?? accounts.find((a) => a.id !== (req.fromAccountId ?? accounts[0]?.id))?.id ?? '')
  const [amount, setAmount] = useState(existing?.amount ?? 0)
  const [date, setDate] = useState(existing?.date ?? today)
  const [description, setDescription] = useState(existing?.description ?? 'Transferência')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  function submit() {
    const errs: Record<string, string> = {}
    if (!from) errs.from = 'Escolha a conta de origem'
    if (!to) errs.to = 'Escolha a conta de destino'
    if (from && from === to) errs.to = 'Escolha uma conta diferente da origem'
    if (amount <= 0) errs.amount = 'Informe um valor maior que zero'
    if (Object.keys(errs).length) return setErrors(errs)
    const candidate: Transfer = {
      id: existing?.id ?? uid(),
      fromAccountId: from,
      toAccountId: to,
      amount,
      date,
      description: description.trim() || 'Transferência',
      notes: notes.trim() || undefined,
      createdAt: existing?.createdAt ?? nowStamp(),
    }
    const v = validate(TransferSchema, candidate)
    if (!v.ok) return setErrors(v.errors)
    savedToast(existing ? 'Transferência atualizada' : 'Transferência registrada', save('transfers', v.data))
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar transferência' : 'Nova transferência'}
      description="Movimenta dinheiro entre suas contas — não conta como receita nem despesa."
      footer={
        <>
          {existing && (
            <Button
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              className="mr-auto text-bad-ink hover:text-bad-ink"
              onClick={async () => {
                if (await confirmAndDelete({ title: 'Excluir transferência?', run: () => remove('transfers', [existing.id]), done: 'Transferência excluída' })) onClose()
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
        <Field label="Valor" error={errors.amount}>
          <MoneyInput value={amount} onChange={setAmount} size="lg" autoFocus={!existing} />
        </Field>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <Field label="De" error={errors.from} hint={from ? `Saldo: ${formatMoney(derived.balances.get(from) ?? 0)}` : undefined}>
            <AccountSelect value={from} onChange={setFrom} />
          </Field>
          <ArrowRight className="mb-[34px] hidden size-4 text-fg-3 sm:block" aria-hidden />
          <Field label="Para" error={errors.to} hint={to ? `Saldo: ${formatMoney(derived.balances.get(to) ?? 0)}` : undefined}>
            <AccountSelect value={to} onChange={setTo} exclude={from} />
          </Field>
        </div>
        <FormGrid>
          <Field label="Data">
            <DateInput value={date} onChange={setDate} />
          </Field>
          <Field label="Descrição">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={80} />
          </Field>
        </FormGrid>
        <Field label="Observações" optional>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />
        </Field>
      </div>
    </Dialog>
  )
}

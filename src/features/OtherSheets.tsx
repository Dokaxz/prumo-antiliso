import { Info, Lightbulb, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { IconTile } from '@/components/icons'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, FormGrid, Input, Select, Switch, Textarea } from '@/components/ui/Field'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { ColorPicker, IconPicker } from '@/components/ui/Pickers'
import { Segmented } from '@/components/ui/Segmented'
import { planDeleteAccount, planDeleteGoal, planDeleteInvestment, remove, save, saveMany } from '@/data/actions'
import { getData, useFinance } from '@/data/store'
import type { SheetRequest } from '@/data/ui'
import { ACCOUNT_TYPE_LABEL, FREQUENCY_LABEL, GOAL_TYPE_LABEL, INVESTMENT_TYPE_LABEL, PAYMENT_METHOD_LABEL, RECURRING_KIND_LABEL } from '@/domain/labels'
import {
  ACCOUNT_TYPES,
  AccountSchema,
  BudgetSchema,
  CATEGORY_KINDS,
  CategorySchema,
  FREQUENCIES,
  GOAL_TYPES,
  GoalContributionSchema,
  GoalSchema,
  INVESTMENT_TYPES,
  InvestmentMovementSchema,
  InvestmentSchema,
  InvestmentValuationSchema,
  PAYMENT_METHODS,
  RECURRING_KINDS,
  RecurringSchema,
  type Account,
  type Budget,
  type Category,
  type Goal,
  type Investment,
  type Recurring,
} from '@/domain/model'
import { averageMonthlyExpense } from '@/domain/planning'
import { useDerived, useToday } from '@/hooks/useFinance'
import { diffDays, formatDate } from '@/lib/dates'
import { formatMoney, formatNumber } from '@/lib/money'
import { nowStamp, uid } from '@/lib/utils'
import { AccountSelect, CategorySelect, confirmAndDelete, DateInput, Hint, savedToast, validate } from './shared'

function DeleteButton({ onClick, label = 'Excluir' }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="ghost" icon={<Trash2 className="size-4" />} className="mr-auto text-bad-ink hover:text-bad-ink" onClick={onClick}>
      {label}
    </Button>
  )
}

function Footer({ onCancel, onSave, saveLabel = 'Salvar', extra }: { onCancel: () => void; onSave: () => void; saveLabel?: string; extra?: React.ReactNode }) {
  return (
    <>
      {extra}
      <Button variant="secondary" onClick={onCancel}>
        Cancelar
      </Button>
      <Button variant="primary" onClick={onSave}>
        {saveLabel}
      </Button>
    </>
  )
}

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------

export function AccountSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'account' }>; onClose: () => void }) {
  const existing = req.id ? getData().accounts.find((a) => a.id === req.id) : undefined
  const derived = useDerived()
  const [form, setForm] = useState<Account>(
    () => existing ?? { id: uid(), name: '', institution: '', type: 'checking', initialBalance: 0, color: '#2F6BFF', includeInTotal: true, archived: false, createdAt: nowStamp() },
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<Account>) => setForm((f) => ({ ...f, ...p }))
  const current = existing ? (derived.balances.get(existing.id) ?? 0) : form.initialBalance

  function submit() {
    if (!form.name.trim()) return setErrors({ name: 'Dê um nome à conta' })
    const v = validate(AccountSchema, { ...form, name: form.name.trim(), institution: form.institution.trim() })
    if (!v.ok) return setErrors(v.errors)
    savedToast(existing ? 'Conta atualizada' : 'Conta criada', save('accounts', v.data))
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar conta' : 'Nova conta'}
      description="Conta corrente, poupança, carteira digital ou dinheiro em espécie."
      footer={
        <Footer
          onCancel={onClose}
          onSave={submit}
          extra={
            existing && (
              <DeleteButton
                onClick={async () => {
                  const plan = planDeleteAccount(getData(), existing.id)
                  if (
                    await confirmAndDelete({
                      title: `Excluir ${existing.name}?`,
                      message: plan.summary.length ? 'Para manter o histórico, prefira arquivar. Excluir remove também:' : undefined,
                      details: plan.summary,
                      run: () => useFinance.getState().apply(plan.patch),
                      done: 'Conta excluída',
                    })
                  )
                    onClose()
                }}
              />
            )
          }
        />
      }
    >
      <div className="space-y-4">
        <FormGrid>
          <Field label="Nome" error={errors.name}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Conta salário" maxLength={40} autoFocus={!existing} />
          </Field>
          <Field label="Instituição">
            <Input value={form.institution} onChange={(e) => set({ institution: e.target.value })} placeholder="Ex.: Banco Horizonte" maxLength={40} />
          </Field>
          <Field label="Tipo">
            <Select value={form.type} onChange={(e) => set({ type: e.target.value as Account['type'] })} options={ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABEL[t] }))} />
          </Field>
          <Field label="Saldo inicial" hint={existing ? `Saldo atual: ${formatMoney(current)}` : 'Quanto há na conta hoje'}>
            <MoneyInput value={form.initialBalance} onChange={(v) => set({ initialBalance: v })} allowNegative />
          </Field>
        </FormGrid>
        <Field label="Cor">
          <ColorPicker value={form.color} onChange={(c) => set({ color: c })} />
        </Field>
        <Switch checked={form.includeInTotal} onChange={(v) => set({ includeInTotal: v })} label="Incluir no saldo total" description="Desative para contas que você não quer somar no saldo disponível e no patrimônio." />
        {existing && <Switch checked={form.archived} onChange={(v) => set({ archived: v })} label="Arquivar conta" description="Some das listas e seleções, mas o histórico continua nos relatórios." />}
        <Field label="Observações" optional>
          <Textarea value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} maxLength={300} />
        </Field>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Categoria
// ---------------------------------------------------------------------------

export function CategorySheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'category' }>; onClose: () => void }) {
  const existing = req.id ? getData().categories.find((c) => c.id === req.id) : undefined
  const [form, setForm] = useState<Category>(() => existing ?? { id: uid(), name: '', kind: req.kind ?? 'expense', color: '#2a78d6', icon: 'circle-dashed', archived: false, createdAt: nowStamp() })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<Category>) => setForm((f) => ({ ...f, ...p }))
  const KIND_LABEL = { expense: 'Despesa', income: 'Receita' } as const
  function submit() {
    if (!form.name.trim()) return setErrors({ name: 'Dê um nome à categoria' })
    const v = validate(CategorySchema, { ...form, name: form.name.trim() })
    if (!v.ok) return setErrors(v.errors)
    savedToast(existing ? 'Categoria atualizada' : 'Categoria criada', save('categories', v.data))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} title={existing ? 'Editar categoria' : 'Nova categoria'} size="sm" footer={<Footer onCancel={onClose} onSave={submit} />}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <IconTile name={form.icon} color={form.color} size="lg" />
          <Field label="Nome" error={errors.name} className="flex-1">
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} autoFocus />
          </Field>
        </div>
        {!existing && (
          <Field label="Tipo">
            <Segmented block size="sm" value={form.kind} onChange={(k) => set({ kind: k })} options={CATEGORY_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
          </Field>
        )}
        <Field label="Cor">
          <ColorPicker value={form.color} onChange={(c) => set({ color: c })} />
        </Field>
        <Field label="Ícone">
          <IconPicker value={form.icon} onChange={(i) => set({ icon: i })} color={form.color} />
        </Field>
        {existing && <Switch checked={form.archived} onChange={(v) => set({ archived: v })} label="Arquivar" description="Não aparece mais para novos lançamentos." />}
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Recorrência / assinatura
// ---------------------------------------------------------------------------

export function RecurringSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'recurring' }>; onClose: () => void }) {
  const today = useToday()
  const data = getData()
  const existing = req.id ? data.recurrings.find((r) => r.id === req.id) : undefined
  const [form, setForm] = useState<Recurring>(
    () =>
      existing ?? {
        id: uid(),
        name: '',
        kind: req.kind ?? 'subscription',
        amount: 0,
        frequency: 'monthly',
        startDate: today,
        nextDate: today,
        source: data.cards.some((c) => c.status === 'active') && req.kind !== 'income' && req.kind !== 'bill'
          ? { kind: 'card', cardId: data.cards.find((c) => c.status === 'active')!.id }
          : { kind: 'account', accountId: data.accounts.find((a) => !a.archived)?.id ?? '' },
        categoryId: data.categories.find((c) => c.kind === (req.kind === 'income' ? 'income' : 'expense') && c.name === (req.kind === 'income' ? 'Salário' : 'Assinaturas'))?.id ?? '',
        autoPost: true,
        alertDays: 3,
        active: true,
        color: '#2F6BFF',
        icon: req.kind === 'income' ? 'briefcase' : 'repeat',
        createdAt: nowStamp(),
      },
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<Recurring>) => setForm((f) => ({ ...f, ...p }))
  const isIncome = form.kind === 'income'

  function submit() {
    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = 'Dê um nome'
    if (form.amount <= 0) errs.amount = 'Informe o valor'
    if (!form.categoryId) errs.categoryId = 'Escolha a categoria'
    if (form.source.kind === 'account' && !form.source.accountId) errs.source = 'Escolha a conta'
    if (form.source.kind === 'card' && !form.source.cardId) errs.source = 'Escolha o cartão'
    if (form.endDate && form.endDate < form.nextDate) errs.endDate = 'O término deve ser depois da próxima cobrança'
    if (Object.keys(errs).length) return setErrors(errs)
    const candidate = { ...form, name: form.name.trim(), startDate: existing ? form.startDate : form.nextDate }
    const v = validate(RecurringSchema, candidate)
    if (!v.ok) return setErrors(v.errors)
    const inverse = save('recurrings', v.data)
    const n = useFinance.getState().runAutomations(today)
    savedToast(existing ? 'Recorrência atualizada' : `${RECURRING_KIND_LABEL[form.kind]} criada`, inverse, n ? `${n} lançamento(s) vencido(s) já registrado(s).` : undefined)
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar recorrência' : 'Nova recorrência'}
      description="Assinaturas, contas fixas e receitas que se repetem."
      footer={
        <Footer
          onCancel={onClose}
          onSave={submit}
          extra={
            existing && (
              <DeleteButton
                onClick={async () => {
                  if (await confirmAndDelete({ title: `Excluir ${existing.name}?`, message: 'Os lançamentos já registrados continuam no histórico.', run: () => remove('recurrings', [existing.id]), done: 'Recorrência excluída' })) onClose()
                }}
              />
            )
          }
        />
      }
    >
      <div className="space-y-4">
        <Segmented
          block
          size="sm"
          value={form.kind}
          onChange={(k) => {
            const toIncome = k === 'income'
            set({
              kind: k,
              categoryId: data.categories.find((c) => c.id === form.categoryId)?.kind === (toIncome ? 'income' : 'expense') ? form.categoryId : '',
              source: toIncome && form.source.kind === 'card' ? { kind: 'account', accountId: data.accounts.find((a) => !a.archived)?.id ?? '' } : form.source,
            })
          }}
          options={RECURRING_KINDS.map((k) => ({ value: k, label: RECURRING_KIND_LABEL[k] }))}
        />
        <FormGrid>
          <Field label="Nome" error={errors.name}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder={isIncome ? 'Ex.: Salário' : 'Ex.: Streaming de música'} maxLength={60} autoFocus={!existing} />
          </Field>
          <Field label="Valor" error={errors.amount}>
            <MoneyInput value={form.amount} onChange={(v) => set({ amount: v })} />
          </Field>
          <Field label="Frequência">
            <Select value={form.frequency} onChange={(e) => set({ frequency: e.target.value as Recurring['frequency'] })} options={FREQUENCIES.map((f) => ({ value: f, label: FREQUENCY_LABEL[f] }))} />
          </Field>
          <Field label={isIncome ? 'Próximo recebimento' : 'Próxima cobrança'} hint={form.nextDate < today && form.autoPost ? 'Data no passado: os lançamentos atrasados serão registrados ao salvar.' : undefined}>
            <DateInput value={form.nextDate} onChange={(d) => set({ nextDate: d, startDate: existing ? form.startDate : d })} />
          </Field>
          <Field label={isIncome ? 'Recebido em' : 'Pagar com'} error={errors.source}>
            <Select
              value={form.source.kind === 'card' ? `card:${form.source.cardId}` : `account:${form.source.accountId}`}
              onChange={(e) => {
                const [k, id] = e.target.value.split(':')
                set({ source: k === 'card' ? { kind: 'card', cardId: id } : { kind: 'account', accountId: id } })
              }}
              options={[
                ...data.accounts.filter((a) => !a.archived).map((a) => ({ value: `account:${a.id}`, label: a.name, group: 'Contas' })),
                ...(isIncome ? [] : data.cards.filter((c) => c.status === 'active').map((c) => ({ value: `card:${c.id}`, label: c.nickname || c.name, group: 'Cartões de crédito' }))),
              ]}
            />
          </Field>
          <Field label="Categoria" error={errors.categoryId}>
            <CategorySelect kind={isIncome ? 'income' : 'expense'} value={form.categoryId} onChange={(id) => set({ categoryId: id })} />
          </Field>
          {form.source.kind === 'account' && (
            <Field label="Forma de pagamento">
              <Select
                value={form.paymentMethod ?? (isIncome ? 'transfer' : 'auto_debit')}
                onChange={(e) => set({ paymentMethod: e.target.value as Recurring['paymentMethod'] })}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))}
              />
            </Field>
          )}
          <Field label="Termina em" optional error={errors.endDate}>
            <Input type="date" value={form.endDate ?? ''} min={form.nextDate} onChange={(e) => set({ endDate: e.target.value || undefined })} />
          </Field>
          <Field label="Avisar antes">
            <Select value={String(form.alertDays)} onChange={(e) => set({ alertDays: Number(e.target.value) })} options={[0, 1, 2, 3, 5, 7, 10].map((d) => ({ value: String(d), label: d === 0 ? 'No dia' : `${d} dia${d > 1 ? 's' : ''} antes` }))} />
          </Field>
        </FormGrid>
        <Switch checked={form.autoPost} onChange={(v) => set({ autoPost: v })} label="Lançar automaticamente" description={form.source.kind === 'card' ? 'Cada cobrança entra sozinha na fatura do cartão.' : 'Cada ocorrência é registrada sozinha na data.'} />
        {existing && <Switch checked={form.active} onChange={(v) => set({ active: v })} label="Ativa" description="Desative para pausar sem perder o histórico." />}
        <Field label="Cor e ícone">
          <div className="space-y-3">
            <ColorPicker value={form.color} onChange={(c) => set({ color: c })} />
            <IconPicker value={form.icon} onChange={(i) => set({ icon: i })} color={form.color} />
          </div>
        </Field>
        <Field label="Observações" optional>
          <Textarea value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} maxLength={300} />
        </Field>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Orçamento, metas e aportes
// ---------------------------------------------------------------------------

export function BudgetSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'budget' }>; onClose: () => void }) {
  const data = getData()
  const existing = req.id ? data.budgets.find((b) => b.id === req.id) : undefined
  const [form, setForm] = useState<Budget>(() => existing ?? { id: uid(), categoryId: null, amount: 0, alertPercent: 80, createdAt: nowStamp() })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const taken = new Set(data.budgets.filter((b) => b.id !== form.id).map((b) => b.categoryId ?? 'total'))
  function submit() {
    if (form.amount <= 0) return setErrors({ amount: 'Informe o limite' })
    if (taken.has(form.categoryId ?? 'total')) return setErrors({ categoryId: 'Já existe um orçamento para essa opção' })
    const v = validate(BudgetSchema, form)
    if (!v.ok) return setErrors(v.errors)
    savedToast(existing ? 'Orçamento atualizado' : 'Orçamento criado', save('budgets', v.data))
    onClose()
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar orçamento' : 'Novo orçamento'}
      description="Limite mensal de gastos (contas + cartões). Renova todo mês."
      size="sm"
      footer={<Footer onCancel={onClose} onSave={submit} extra={existing && <DeleteButton onClick={async () => (await confirmAndDelete({ title: 'Excluir orçamento?', run: () => remove('budgets', [existing.id]), done: 'Orçamento excluído' })) && onClose()} />} />}
    >
      <div className="space-y-4">
        <Field label="Aplicar a" error={errors.categoryId}>
          <Select
            value={form.categoryId ?? ''}
            onChange={(e) => setForm({ ...form, categoryId: e.target.value || null })}
            options={[{ value: '', label: 'Todos os gastos do mês' }, ...data.categories.filter((c) => c.kind === 'expense' && !c.archived).map((c) => ({ value: c.id, label: c.name, group: 'Por categoria' }))]}
          />
        </Field>
        <Field label="Limite mensal" error={errors.amount}>
          <MoneyInput value={form.amount} onChange={(v) => setForm({ ...form, amount: v })} size="lg" autoFocus={!existing} />
        </Field>
        <Field label={`Alertar ao atingir ${form.alertPercent}%`}>
          <input type="range" min={50} max={100} step={5} value={form.alertPercent} onChange={(e) => setForm({ ...form, alertPercent: Number(e.target.value) })} className="w-full accent-[var(--primary)]" />
        </Field>
      </div>
    </Dialog>
  )
}

export function GoalSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'goal' }>; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const data = getData()
  const existing = req.id ? data.goals.find((g) => g.id === req.id) : undefined
  const [form, setForm] = useState<Goal>(
    () => existing ?? { id: uid(), name: '', type: 'saving', target: 0, horizon: 'short', color: '#1baf7a', icon: 'target', tracking: 'manual', archived: false, createdAt: nowStamp() },
  )
  const [initial, setInitial] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<Goal>) => setForm((f) => ({ ...f, ...p }))
  const avg = averageMonthlyExpense(derived.expenses, today, 6)

  function submit() {
    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = 'Dê um nome à meta'
    if (form.target <= 0) errs.target = 'Informe o valor da meta'
    if (form.tracking === 'account' && !form.accountId) errs.accountId = 'Escolha a conta'
    if (form.deadline && form.deadline <= today) errs.deadline = 'O prazo precisa ser no futuro'
    if (Object.keys(errs).length) return setErrors(errs)
    const candidate = { ...form, name: form.name.trim(), accountId: form.tracking === 'account' ? form.accountId : undefined }
    const v = validate(GoalSchema, candidate)
    if (!v.ok) return setErrors(v.errors)
    const contributions = !existing && form.tracking === 'manual' && initial > 0 ? [{ id: uid(), goalId: v.data.id, amount: initial, date: today, note: 'Valor inicial', createdAt: nowStamp() }] : []
    savedToast(existing ? 'Meta atualizada' : 'Meta criada', saveMany({ goals: [v.data], goalContributions: contributions }))
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar meta' : 'Nova meta'}
      footer={
        <Footer
          onCancel={onClose}
          onSave={submit}
          extra={
            existing && (
              <DeleteButton
                onClick={async () => {
                  const plan = planDeleteGoal(getData(), existing.id)
                  if (await confirmAndDelete({ title: `Excluir ${existing.name}?`, details: plan.summary, run: () => useFinance.getState().apply(plan.patch), done: 'Meta excluída' })) onClose()
                }}
              />
            )
          }
        />
      }
    >
      <div className="space-y-4">
        <Field label="Tipo">
          <Select value={form.type} onChange={(e) => set({ type: e.target.value as Goal['type'], icon: e.target.value === 'emergency' ? 'shield' : e.target.value === 'purchase' ? 'shopping-bag' : form.icon })} options={GOAL_TYPES.map((t) => ({ value: t, label: GOAL_TYPE_LABEL[t] }))} />
        </Field>
        <FormGrid>
          <Field label="Nome" error={errors.name}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Viagem de férias" maxLength={50} autoFocus={!existing} />
          </Field>
          <Field label="Quanto quer juntar" error={errors.target}>
            <MoneyInput value={form.target} onChange={(v) => set({ target: v })} />
          </Field>
          <Field label="Prazo" optional error={errors.deadline}>
            <Input
              type="date"
              value={form.deadline ?? ''}
              min={today}
              onChange={(e) => {
                const d = e.target.value || undefined
                set({ deadline: d, horizon: d && diffDays(today, d) > 365 ? 'long' : 'short' })
              }}
            />
          </Field>
          <Field label="Horizonte">
            <Segmented block size="sm" value={form.horizon} onChange={(h) => set({ horizon: h })} options={[{ value: 'short', label: 'Curto prazo' }, { value: 'long', label: 'Longo prazo' }]} />
          </Field>
        </FormGrid>
        {form.type === 'emergency' && avg > 0 && (
          <Hint tone="primary" icon={<Lightbulb />}>
            Seus gastos médios são {formatMoney(avg)}/mês. Uma reserva de 6 meses seria {formatMoney(avg * 6)}.{' '}
            <button type="button" className="font-semibold text-primary-ink underline" onClick={() => set({ target: avg * 6 })}>
              Usar este valor
            </button>
          </Hint>
        )}
        <Field label="Como acompanhar o progresso">
          <Segmented
            block
            size="sm"
            value={form.tracking}
            onChange={(t) => set({ tracking: t })}
            options={[
              { value: 'manual', label: 'Aportes que eu registrar' },
              { value: 'account', label: 'Saldo de uma conta' },
            ]}
          />
        </Field>
        {form.tracking === 'account' ? (
          <Field label="Conta vinculada" error={errors.accountId} hint="O progresso é o saldo atual desta conta (ex.: poupança da reserva).">
            <AccountSelect value={form.accountId ?? ''} onChange={(id) => set({ accountId: id })} />
          </Field>
        ) : (
          !existing && (
            <Field label="Já tenho guardado" optional>
              <MoneyInput value={initial} onChange={setInitial} />
            </Field>
          )
        )}
        <Field label="Cor e ícone">
          <div className="space-y-3">
            <ColorPicker value={form.color} onChange={(c) => set({ color: c })} />
            <IconPicker value={form.icon} onChange={(i) => set({ icon: i })} color={form.color} />
          </div>
        </Field>
        {existing && <Switch checked={form.archived} onChange={(v) => set({ archived: v })} label="Arquivar meta" />}
      </div>
    </Dialog>
  )
}

export function ContributionSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'contribution' }>; onClose: () => void }) {
  const today = useToday()
  const goal = getData().goals.find((g) => g.id === req.goalId)
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!goal) return null
  function submit() {
    if (amount <= 0) return setError('Informe o valor')
    const v = validate(GoalContributionSchema, { id: uid(), goalId: goal!.id, amount: direction === 'in' ? amount : -amount, date, note: note.trim() || undefined, createdAt: nowStamp() })
    if (!v.ok) return setError(Object.values(v.errors)[0])
    savedToast(direction === 'in' ? 'Aporte registrado' : 'Retirada registrada', save('goalContributions', v.data))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} title={`Movimentar meta · ${goal.name}`} description="Registro de controle: o dinheiro continua nas suas contas." size="sm" footer={<Footer onCancel={onClose} onSave={submit} />}>
      <div className="space-y-4">
        <Segmented block value={direction} onChange={setDirection} options={[{ value: 'in', label: 'Guardar' }, { value: 'out', label: 'Retirar' }]} />
        <Field label="Valor" error={error}>
          <MoneyInput value={amount} onChange={setAmount} size="lg" autoFocus />
        </Field>
        <Field label="Data">
          <DateInput value={date} onChange={setDate} />
        </Field>
        <Field label="Nota" optional>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
        </Field>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Investimentos
// ---------------------------------------------------------------------------

export function InvestmentSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'investment' }>; onClose: () => void }) {
  const today = useToday()
  const existing = req.id ? getData().investments.find((i) => i.id === req.id) : undefined
  const [form, setForm] = useState<Investment>(() => existing ?? { id: uid(), name: '', type: 'cdb', institution: '', color: '#2a78d6', archived: false, createdAt: nowStamp() })
  const [applied, setApplied] = useState(0)
  const [appliedDate, setAppliedDate] = useState(today)
  const [fromAccount, setFromAccount] = useState('')
  const [currentValue, setCurrentValue] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (p: Partial<Investment>) => setForm((f) => ({ ...f, ...p }))

  function submit() {
    const errs: Record<string, string> = {}
    if (!form.name.trim()) errs.name = 'Dê um nome'
    if (!existing && applied <= 0) errs.applied = 'Informe quanto foi aplicado'
    if (Object.keys(errs).length) return setErrors(errs)
    const v = validate(InvestmentSchema, { ...form, name: form.name.trim() })
    if (!v.ok) return setErrors(v.errors)
    if (existing) {
      savedToast('Investimento atualizado', save('investments', v.data))
      return onClose()
    }
    const movement = InvestmentMovementSchema.parse({ id: uid(), investmentId: v.data.id, type: 'contribution', amount: applied, date: appliedDate, accountId: fromAccount || undefined, createdAt: nowStamp() })
    const valuations = currentValue > 0 && currentValue !== applied ? [InvestmentValuationSchema.parse({ id: uid(), investmentId: v.data.id, value: currentValue, date: today, createdAt: nowStamp() })] : []
    savedToast('Investimento adicionado', saveMany({ investments: [v.data], investmentMovements: [movement], investmentValuations: valuations }), fromAccount ? 'O valor saiu da conta escolhida (não é despesa).' : undefined)
    onClose()
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? 'Editar investimento' : 'Novo investimento'}
      description="Cadastro manual — o app não busca cotações."
      footer={
        <Footer
          onCancel={onClose}
          onSave={submit}
          extra={
            existing && (
              <DeleteButton
                onClick={async () => {
                  const plan = planDeleteInvestment(getData(), existing.id)
                  if (await confirmAndDelete({ title: `Excluir ${existing.name}?`, details: plan.summary, run: () => useFinance.getState().apply(plan.patch), done: 'Investimento excluído' })) onClose()
                }}
              />
            )
          }
        />
      }
    >
      <div className="space-y-4">
        <FormGrid>
          <Field label="Nome" error={errors.name}>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: CDB 110% CDI" maxLength={60} autoFocus={!existing} />
          </Field>
          <Field label="Tipo">
            <Select value={form.type} onChange={(e) => set({ type: e.target.value as Investment['type'] })} options={INVESTMENT_TYPES.map((t) => ({ value: t, label: INVESTMENT_TYPE_LABEL[t] }))} />
          </Field>
          <Field label="Instituição" optional>
            <Input value={form.institution} onChange={(e) => set({ institution: e.target.value })} maxLength={40} />
          </Field>
          <Field label="Código / ticker" optional>
            <Input value={form.ticker ?? ''} onChange={(e) => set({ ticker: e.target.value.toUpperCase() || undefined })} maxLength={16} placeholder="Ex.: IVVB11" />
          </Field>
          {(form.type === 'acoes' || form.type === 'fii' || form.type === 'etf' || form.type === 'cripto') && (
            <Field label="Quantidade" optional>
              <Input type="number" min={0} step="any" value={form.quantity ?? ''} onChange={(e) => set({ quantity: e.target.value === '' ? undefined : Number(e.target.value) })} />
            </Field>
          )}
        </FormGrid>
        {!existing && (
          <>
            <FormGrid>
              <Field label="Valor aplicado" error={errors.applied}>
                <MoneyInput value={applied} onChange={setApplied} />
              </Field>
              <Field label="Data da aplicação">
                <DateInput value={appliedDate} onChange={setAppliedDate} max={today} />
              </Field>
              <Field label="Debitar da conta" optional hint="Se escolher, o saldo da conta diminui (transferência, não despesa).">
                <AccountSelect value={fromAccount} onChange={setFromAccount} allowNone="Não debitar" />
              </Field>
              <Field label="Valor atual" optional hint="Deixe em branco se for igual ao aplicado.">
                <MoneyInput value={currentValue} onChange={setCurrentValue} />
              </Field>
            </FormGrid>
          </>
        )}
        <Field label="Cor">
          <ColorPicker value={form.color} onChange={(c) => set({ color: c })} />
        </Field>
        {existing && <Switch checked={form.archived} onChange={(v) => set({ archived: v })} label="Arquivar (investimento encerrado)" />}
        <Field label="Observações" optional>
          <Textarea value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} maxLength={300} />
        </Field>
      </div>
    </Dialog>
  )
}

export function InvestmentMovementSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'investmentMovement' }>; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const inv = derived.investments.find((i) => i.investment.id === req.investmentId)
  const [type, setType] = useState<'contribution' | 'withdrawal'>(req.movementType ?? 'contribution')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(today)
  const [accountId, setAccountId] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!inv) return null
  function submit() {
    if (amount <= 0) return setError('Informe o valor')
    if (type === 'withdrawal' && amount > inv!.current) return setError(`O valor atual do investimento é ${formatMoney(inv!.current)}`)
    const v = validate(InvestmentMovementSchema, { id: uid(), investmentId: inv!.investment.id, type, amount, date, accountId: accountId || undefined, notes: notes.trim() || undefined, createdAt: nowStamp() })
    if (!v.ok) return setError(Object.values(v.errors)[0])
    savedToast(type === 'contribution' ? 'Aporte registrado' : 'Resgate registrado', save('investmentMovements', v.data))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} title={inv.investment.name} description={`Valor atual: ${formatMoney(inv.current)}`} size="sm" footer={<Footer onCancel={onClose} onSave={submit} />}>
      <div className="space-y-4">
        <Segmented block value={type} onChange={setType} options={[{ value: 'contribution', label: 'Aporte' }, { value: 'withdrawal', label: 'Resgate' }]} />
        <Field label="Valor" error={error}>
          <MoneyInput value={amount} onChange={setAmount} size="lg" autoFocus />
        </Field>
        <Field label="Data">
          <DateInput value={date} onChange={setDate} />
        </Field>
        <Field label={type === 'contribution' ? 'Debitar da conta' : 'Creditar na conta'} optional hint="Movimenta o saldo da conta sem contar como receita ou despesa.">
          <AccountSelect value={accountId} onChange={setAccountId} allowNone="Nenhuma conta" />
        </Field>
        <Field label="Observações" optional>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} />
        </Field>
      </div>
    </Dialog>
  )
}

export function ValuationSheet({ req, onClose }: { req: Extract<SheetRequest, { type: 'valuation' }>; onClose: () => void }) {
  const today = useToday()
  const derived = useDerived()
  const inv = derived.investments.find((i) => i.investment.id === req.investmentId)
  const [mode, setMode] = useState<'total' | 'unit'>('total')
  const [value, setValue] = useState(inv?.current ?? 0)
  const [unit, setUnit] = useState(0)
  const [date, setDate] = useState(today)
  const [error, setError] = useState<string | null>(null)
  if (!inv) return null
  const qty = inv.investment.quantity
  const total = mode === 'unit' && qty ? Math.round(unit * qty) : value
  function submit() {
    if (total < 0) return setError('Valor inválido')
    const v = validate(InvestmentValuationSchema, { id: uid(), investmentId: inv!.investment.id, value: total, date, createdAt: nowStamp() })
    if (!v.ok) return setError(Object.values(v.errors)[0])
    savedToast('Valor atualizado', save('investmentValuations', v.data))
    onClose()
  }
  return (
    <Dialog open onClose={onClose} title="Atualizar valor" description={inv.investment.name} size="sm" footer={<Footer onCancel={onClose} onSave={submit} />}>
      <div className="space-y-4">
        {qty ? (
          <Segmented block size="sm" value={mode} onChange={setMode} options={[{ value: 'total', label: 'Valor total' }, { value: 'unit', label: `Preço × ${formatNumber(qty, qty % 1 ? 4 : 0)}` }]} />
        ) : null}
        {mode === 'unit' && qty ? (
          <Field label="Preço unitário" hint={`Total: ${formatMoney(total)}`} error={error}>
            <MoneyInput value={unit} onChange={setUnit} size="lg" autoFocus />
          </Field>
        ) : (
          <Field label="Valor atual total" error={error} hint="Consulte o extrato da corretora ou banco.">
            <MoneyInput value={value} onChange={setValue} size="lg" autoFocus />
          </Field>
        )}
        <Field label="Data da cotação">
          <DateInput value={date} onChange={setDate} max={today} />
        </Field>
        <Hint icon={<Info />}>Aportes e resgates feitos depois desta data são somados automaticamente. Última atualização: {formatDate(inv.lastValuation?.date)}.</Hint>
      </div>
    </Dialog>
  )
}



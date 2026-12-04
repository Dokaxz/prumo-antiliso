import { ArrowLeftRight, Copy, CreditCard, Ellipsis, LineChart, Paperclip, Pencil, Repeat, Check, Trash2 } from 'lucide-react'
import { IconTile } from '@/components/icons'
import { Amount, Badge } from '@/components/ui/Display'
import { Menu, type MenuItem } from '@/components/ui/Menu'
import { IconButton } from '@/components/ui/Button'
import { markTransactionPaid, remove } from '@/data/actions'
import { useUI } from '@/data/ui'
import type { Derived } from '@/domain/derive'
import type { Movement } from '@/domain/ledger'
import { PAYMENT_METHOD_LABEL } from '@/domain/labels'
import { formatDate, formatMonth, type ISODate } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { confirmAndDelete, savedToast } from '@/features/shared'

/** Abre o formulário certo para editar uma movimentação. */
export function openMovement(m: Movement) {
  const open = useUI.getState().openSheet
  switch (m.ref.collection) {
    case 'transactions':
      return open({ type: 'transaction', id: m.ref.id })
    case 'transfers':
      return open({ type: 'transfer', id: m.ref.id })
    case 'cardEntries':
      return open({ type: 'cardEntry', id: m.ref.id })
    case 'invoicePayments':
      return m.cardId && open({ type: 'invoicePayment', cardId: m.cardId, id: m.ref.id })
    case 'investmentMovements':
      return m.investmentId && open({ type: 'investmentMovement', investmentId: m.investmentId })
  }
}

export function movementMeta(m: Movement, d: Derived) {
  const cat = m.categoryId ? d.categoryById.get(m.categoryId) : undefined
  const acc = m.accountId ? d.accountById.get(m.accountId)?.name : undefined
  const toAcc = m.toAccountId ? d.accountById.get(m.toAccountId)?.name : undefined
  const card = m.cardId ? d.cardById.get(m.cardId) : undefined
  const parts: string[] = []
  let icon = cat?.icon
  let color = cat?.color ?? '#8b93a1'
  switch (m.kind) {
    case 'transfer':
      parts.push(`${acc ?? '?'} → ${toAcc ?? '?'}`)
      icon = 'repeat'
      color = '#7C6CF0'
      break
    case 'invoice_payment':
      parts.push(`Fatura ${formatMonth(m.subtype ?? '', 'short').replace('.', '')} · ${card?.nickname || card?.name || 'cartão'}`, acc ? `de ${acc}` : '')
      icon = 'credit-card'
      color = '#2a78d6'
      break
    case 'card':
      if (cat) parts.push(cat.name)
      parts.push(card?.nickname || card?.name || 'Cartão')
      if (m.installments && m.installments > 1) parts.push(`${m.installments}x`)
      break
    case 'investment':
      parts.push(acc ? `Conta ${acc}` : 'Sem conta vinculada')
      icon = 'trending-up'
      color = '#1baf7a'
      break
    default:
      if (cat) parts.push(cat.name)
      if (acc) parts.push(acc)
      if (m.paymentMethod) parts.push(PAYMENT_METHOD_LABEL[m.paymentMethod])
  }
  return { icon, color, subtitle: parts.filter(Boolean).join(' · ') }
}

const KIND_ICON = { transfer: ArrowLeftRight, invoice_payment: CreditCard, investment: LineChart } as const

export function MovementRow({ m, d, today, showDate }: { m: Movement; d: Derived; today: ISODate; showDate?: boolean }) {
  const meta = movementMeta(m, d)
  const openSheet = useUI((s) => s.openSheet)
  const pending = m.status === 'pending'
  const late = pending && m.date < today
  const items: Array<MenuItem | 'separator'> = [{ label: 'Editar', icon: <Pencil />, onSelect: () => openMovement(m) }]
  if (m.ref.collection === 'transactions') {
    items.push({ label: 'Duplicar', icon: <Copy />, onSelect: () => openSheet({ type: 'transaction', duplicateOf: m.ref.id }) })
    if (pending)
      items.push({
        label: m.kind === 'income' ? 'Marcar como recebida' : 'Marcar como paga',
        icon: <Check />,
        onSelect: () => {
          const inv = markTransactionPaid(m.ref.id, today)
          if (inv) savedToast(m.kind === 'income' ? 'Recebimento confirmado' : 'Conta paga', inv, 'Registrada com a data de hoje.')
        },
      })
  }
  if (m.ref.collection === 'cardEntries') items.push({ label: 'Duplicar', icon: <Copy />, onSelect: () => openSheet({ type: 'cardEntry', duplicateOf: m.ref.id }) })
  if (m.ref.collection !== 'investmentMovements') {
    items.push('separator', {
      label: 'Excluir',
      icon: <Trash2 />,
      danger: true,
      onSelect: () =>
        void confirmAndDelete({
          title: 'Excluir movimentação?',
          message: m.installments && m.installments > 1 ? `Todas as ${m.installments} parcelas serão removidas.` : undefined,
          run: () => remove(m.ref.collection, [m.ref.id]),
          done: 'Movimentação excluída',
        }),
    })
  }
  const SpecialIcon = KIND_ICON[m.kind as keyof typeof KIND_ICON]
  return (
    <div className="group flex items-center gap-3 rounded-ctl px-2 py-2.5 transition-colors hover:bg-surface-2/70">
      <button type="button" onClick={() => openMovement(m)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        {SpecialIcon ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[calc(var(--r-ctl)+1px)] bg-surface-3 text-fg-2">
            <SpecialIcon className="size-[18px]" aria-hidden />
          </span>
        ) : (
          <IconTile name={meta.icon} color={meta.color} />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-medium text-fg">{m.description}</span>
            {m.recurringId && <Repeat className="size-3.5 shrink-0 text-fg-3" aria-label="Recorrente" />}
            {m.attachments > 0 && <Paperclip className="size-3.5 shrink-0 text-fg-3" aria-label="Com anexo" />}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
            {showDate && <span className="shrink-0">{formatDate(m.date, 'short')} ·</span>}
            <span className="truncate">{meta.subtitle}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Amount value={m.amount} sign={m.kind === 'card' && m.subtype === 'refund' ? 1 : m.sign} className="text-[14px]" />
          {pending && <Badge tone={late ? 'bad' : 'warn'}>{late ? 'Atrasada' : m.kind === 'income' ? 'A receber' : 'A pagar'}</Badge>}
          {m.kind === 'card' && m.subtype === 'refund' && <Badge tone="good">Estorno</Badge>}
        </span>
      </button>
      <Menu
        items={items}
        trigger={(p) => (
          <IconButton label="Ações" size="sm" className={cn('opacity-60 group-hover:opacity-100')} {...p}>
            <Ellipsis className="size-4" />
          </IconButton>
        )}
      />
    </div>
  )
}

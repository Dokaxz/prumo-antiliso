import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronDown, CreditCard, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Menu } from '@/components/ui/Menu'
import { toast } from '@/components/ui/Toast'
import { getData } from '@/data/store'
import { useUI, type SheetRequest } from '@/data/ui'

interface QuickOption {
  label: string
  hint: string
  icon: ReactNode
  color: string
  request: () => SheetRequest | null
}

function options(): QuickOption[] {
  return [
    { label: 'Despesa', hint: 'Pix, débito, boleto, dinheiro', icon: <ArrowUpRight />, color: 'var(--neg)', request: () => ({ type: 'transaction', txType: 'expense' }) },
    { label: 'Receita', hint: 'Salário, freelance, reembolso', icon: <ArrowDownLeft />, color: 'var(--pos)', request: () => ({ type: 'transaction', txType: 'income' }) },
    {
      label: 'Compra no cartão',
      hint: 'À vista, parcelada, estorno',
      icon: <CreditCard />,
      color: 'var(--primary)',
      request: () => {
        if (!getData().cards.length) {
          toast.info('Cadastre um cartão de crédito primeiro.')
          return { type: 'card' }
        }
        return { type: 'cardEntry' }
      },
    },
    {
      label: 'Transferência',
      hint: 'Entre suas contas',
      icon: <ArrowLeftRight />,
      color: 'var(--accent)',
      request: () => {
        if (getData().accounts.filter((a) => !a.archived).length < 2) {
          toast.info('Você precisa de pelo menos duas contas para transferir.')
          return { type: 'account' }
        }
        return { type: 'transfer' }
      },
    },
  ]
}

function needsAccount(req: SheetRequest): boolean {
  return (req.type === 'transaction' || req.type === 'transfer') && getData().accounts.filter((a) => !a.archived).length === 0
}

export function openQuick(opt: QuickOption) {
  const req = opt.request()
  if (!req) return
  if (needsAccount(req)) {
    toast.info('Cadastre uma conta primeiro — é de onde sai e para onde entra o dinheiro.')
    useUI.getState().openSheet({ type: 'account' })
    return
  }
  useUI.getState().openSheet(req)
}

export function QuickAddMenu() {
  return (
    <Menu
      align="end"
      trigger={(p) => (
        <Button variant="primary" size="sm" icon={<Plus className="size-4" />} iconRight={<ChevronDown className="size-3.5 opacity-80" />} {...p}>
          Novo lançamento
        </Button>
      )}
      items={options().map((o) => ({ label: o.label, icon: o.icon, onSelect: () => openQuick(o) }))}
    />
  )
}

export function QuickAddSheet() {
  const open = useUI((s) => s.quickAddOpen)
  const setOpen = useUI((s) => s.setQuickAddOpen)
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Novo lançamento" variant="modal" size="sm">
      <div className="grid gap-2 pt-1">
        {options().map((o) => (
          <button
            key={o.label}
            type="button"
            onClick={() => {
              setOpen(false)
              openQuick(o)
            }}
            className="flex items-center gap-3 rounded-ctl border border-line bg-surface-2 px-3 py-3 text-left transition-colors hover:border-line-strong hover:bg-surface-3"
          >
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-ctl [&>svg]:size-5"
              style={{ background: `color-mix(in oklab, ${o.color} 16%, transparent)`, color: o.color }}
            >
              {o.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[14.5px] font-semibold text-fg">{o.label}</span>
              <span className="block text-xs text-fg-3">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

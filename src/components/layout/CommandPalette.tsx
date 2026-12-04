import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CornerDownLeft, CreditCard, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Amount, Kbd } from '@/components/ui/Display'
import { Dialog } from '@/components/ui/Dialog'
import { useUI, type SheetRequest } from '@/data/ui'
import { PAGES, searchAll, SEARCH_GROUP_LABEL, type SearchResult } from '@/domain/search'
import { useData, useDerived } from '@/hooks/useFinance'
import { cn } from '@/lib/utils'

interface Row {
  key: string
  group: string
  title: string
  subtitle?: string
  icon?: ReactNode
  right?: ReactNode
  run: () => void
}

const ACTIONS: Array<{ title: string; icon: ReactNode; req: SheetRequest }> = [
  { title: 'Nova despesa', icon: <ArrowUpRight />, req: { type: 'transaction', txType: 'expense' } },
  { title: 'Nova receita', icon: <ArrowDownLeft />, req: { type: 'transaction', txType: 'income' } },
  { title: 'Nova compra no cartão', icon: <CreditCard />, req: { type: 'cardEntry' } },
  { title: 'Nova transferência', icon: <ArrowLeftRight />, req: { type: 'transfer' } },
]

export function CommandPalette() {
  const open = useUI((s) => s.commandOpen)
  const setOpen = useUI((s) => s.setCommandOpen)
  const openSheet = useUI((s) => s.openSheet)
  const data = useData()
  const derived = useDerived()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setActive(0)
    }
  }, [open])

  const rows: Row[] = useMemo(() => {
    if (!open) return []
    const go = (link: string) => () => {
      setOpen(false)
      navigate(link)
    }
    if (!q.trim()) {
      return [
        ...ACTIONS.map((a) => ({ key: a.title, group: 'Ações rápidas', title: a.title, icon: a.icon, run: () => openSheet(a.req) })),
        ...PAGES.map((p) => ({ key: p.link, group: 'Ir para', title: p.title, run: go(p.link) })),
      ]
    }
    const results: SearchResult[] = searchAll(data, derived, q)
    return results.map((r) => ({
      key: r.key,
      group: SEARCH_GROUP_LABEL[r.kind],
      title: r.title,
      subtitle: r.subtitle,
      right: r.amount !== undefined ? <Amount value={r.amount} sign={r.sign ?? 0} className="text-[13px]" /> : undefined,
      run: go(r.link),
    }))
  }, [open, q, data, derived, navigate, openSheet, setOpen])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  let lastGroup = ''
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Buscar" variant="modal" size="lg" animate={false}>
      <div className="sticky top-0 z-[1] -mx-1 bg-surface px-1 pb-3">
        <div className="flex h-11 items-center gap-2 rounded-ctl border border-line bg-surface-2 px-3 focus-within:border-primary">
          <Search className="size-4 text-fg-3" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((a) => Math.min(rows.length - 1, a + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((a) => Math.max(0, a - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                rows[active]?.run()
              }
            }}
            placeholder="Compras, receitas, cartões, faturas, contas, valores…"
            aria-label="Buscar"
            className="h-full w-full bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-3"
          />
        </div>
      </div>
      <div ref={listRef} role="listbox" aria-label="Resultados" className="min-h-[200px]">
        {rows.length === 0 && (
          <div className="py-10 text-center text-sm text-fg-3">
            Nada encontrado para “{q}”. Tente o nome de uma compra, categoria, cartão ou um valor como 45,90.
          </div>
        )}
        {rows.map((r, i) => {
          const header = r.group !== lastGroup ? r.group : null
          lastGroup = r.group
          return (
            <div key={r.key}>
              {header && <p className="px-2 pb-1 pt-3 text-[11.5px] font-medium text-fg-3">{header}</p>}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                data-idx={i}
                onMouseMove={() => setActive(i)}
                onClick={r.run}
                className={cn('flex w-full items-center gap-3 rounded-ctl px-2 py-2 text-left', i === active ? 'bg-surface-2' : '')}
              >
                {r.icon && <span className="flex size-8 shrink-0 items-center justify-center rounded-ctl bg-primary-soft text-primary-ink [&>svg]:size-4">{r.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">{r.title}</span>
                  {r.subtitle && <span className="block truncate text-xs text-fg-3">{r.subtitle}</span>}
                </span>
                {r.right}
                {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-fg-3" aria-hidden />}
              </button>
            </div>
          )
        })}
      </div>
      <div className="mt-3 hidden items-center gap-3 border-t border-line pt-3 text-[11.5px] text-fg-3 md:flex">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navegar
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Enter</Kbd> abrir
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Esc</Kbd> fechar
        </span>
      </div>
    </Dialog>
  )
}

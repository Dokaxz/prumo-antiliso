import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

export interface MenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}

interface MenuProps {
  trigger: (props: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu' }) => ReactNode
  items: Array<MenuItem | 'separator'>
  align?: 'start' | 'end'
}

/** Menu suspenso em portal (não é cortado por containers com overflow). Navegável por teclado. */
export function Menu({ trigger, items, align = 'end' }: MenuProps) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number; flipUp: boolean }>({ top: 0, left: 0, flipUp: false })

  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const r = anchor.current.getBoundingClientRect()
    const width = 210
    const left = align === 'end' ? Math.max(8, r.right - width) : Math.min(r.left, window.innerWidth - width - 8)
    const estimated = items.length * 38 + 12
    const flipUp = r.bottom + estimated > window.innerHeight - 8 && r.top > estimated
    setPos({ top: flipUp ? r.top - 6 : r.bottom + 6, left, flipUp })
  }, [open, align, items.length])

  useEffect(() => {
    if (!open) return
    const first = panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')
    first?.focus()
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        anchor.current?.querySelector<HTMLElement>('button')?.focus()
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const btns = [...(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
        const i = btns.indexOf(document.activeElement as HTMLButtonElement)
        const next = e.key === 'ArrowDown' ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length
        btns[next]?.focus()
      }
    }
    const onScroll = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  const host = (open && (anchor.current?.closest('dialog') as HTMLElement | null)) || document.body

  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger({ onClick: () => setOpen((v) => !v), 'aria-expanded': open, 'aria-haspopup': 'menu' })}
      </span>
      {open &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            style={{ top: pos.top, left: pos.left, transform: pos.flipUp ? 'translateY(-100%)' : undefined }}
            className="anim-pop fixed z-[80] w-[210px] rounded-ctl border border-line bg-surface p-1 shadow-pop"
          >
            {items.map((it, i) =>
              it === 'separator' ? (
                <div key={`sep-${i}`} className="my-1 h-px bg-line" />
              ) : (
                <button
                  key={it.label}
                  type="button"
                  role="menuitem"
                  disabled={it.disabled}
                  onClick={() => {
                    setOpen(false)
                    it.onSelect()
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-[calc(var(--r-ctl)-3px)] px-2.5 py-2 text-left text-sm outline-none transition-colors disabled:opacity-40',
                    it.danger ? 'text-bad-ink hover:bg-bad/10 focus:bg-bad/10' : 'text-fg hover:bg-surface-2 focus:bg-surface-2',
                  )}
                >
                  {it.icon && <span className="text-fg-3 [&>svg]:size-4">{it.icon}</span>}
                  {it.label}
                </button>
              ),
            )}
          </div>,
          host,
        )}
    </>
  )
}

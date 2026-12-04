import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { IconButton } from './Button'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** sheet: painel lateral (desktop) / folha inferior (celular). modal: centralizado. */
  variant?: 'sheet' | 'modal'
  size?: 'sm' | 'md' | 'lg'
  headerExtra?: ReactNode
  /** Desliga a animação de entrada (ações frequentes, como a busca pelo teclado). */
  animate?: boolean
}

let openCount = 0

/** Diálogo acessível baseado no elemento nativo <dialog> (foco preso, Esc, camada superior). */
export function Dialog({ open, onClose, title, description, children, footer, variant = 'sheet', size = 'md', headerExtra, animate = true }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const downOnBackdrop = useRef(false)
  const titleId = useId()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      openCount++
      document.documentElement.style.overflow = 'hidden'
    }
    return () => {
      if (open && el.open) {
        el.close()
        openCount = Math.max(0, openCount - 1)
        if (openCount === 0) document.documentElement.style.overflow = ''
      }
    }
  }, [open])

  if (!open) return null

  const width = size === 'sm' ? 'md:max-w-[420px]' : size === 'lg' ? 'md:max-w-[720px]' : 'md:max-w-[540px]'

  return (
    <dialog
      ref={ref}
      data-variant={variant}
      data-animate={animate ? undefined : 'false'}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && downOnBackdrop.current) onClose()
      }}
      className={cn(
        'fixed inset-0 h-dvh w-screen overflow-hidden bg-transparent outline-none',
        'flex items-end',
        variant === 'sheet' ? 'md:items-stretch md:justify-end' : 'md:items-center md:justify-center md:p-6',
      )}
    >
      <div
        className={cn(
          'sheet-panel flex max-h-[92dvh] w-full flex-col overflow-hidden border-line bg-surface shadow-pop',
          'rounded-t-[calc(var(--r-card)+6px)] border-t md:max-h-none',
          variant === 'sheet'
            ? cn('md:h-dvh md:rounded-none md:border-l md:border-t-0', width)
            : cn('md:max-h-[88dvh] md:rounded-card md:border', width),
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong md:hidden" aria-hidden />
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-4 md:px-6 md:pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.01em] text-fg">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-[13px] text-fg-3">{description}</p>}
          </div>
          <div className="flex items-center gap-1">
            {headerExtra}
            <IconButton label="Fechar" size="sm" onClick={onClose} className="-mr-1.5">
              <X className="size-[18px]" />
            </IconButton>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 md:px-6">{children}</div>
        {footer && (
          <footer className="safe-bottom flex shrink-0 items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3 md:px-6">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  )
}

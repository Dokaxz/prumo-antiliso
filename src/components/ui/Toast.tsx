import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { create } from 'zustand'
import { cn, uid } from '@/lib/utils'

type Tone = 'success' | 'error' | 'info'

interface ToastItem {
  id: string
  message: string
  description?: string
  tone: Tone
  action?: { label: string; onClick: () => void }
  duration: number
}

interface ToastState {
  items: ToastItem[]
  push(t: Omit<ToastItem, 'id'>): string
  dismiss(id: string): void
}

const useToasts = create<ToastState>()((set, get) => ({
  items: [],
  push(t) {
    const id = uid()
    set({ items: [...get().items.slice(-3), { ...t, id }] })
    if (t.duration > 0) setTimeout(() => get().dismiss(id), t.duration)
    return id
  },
  dismiss(id) {
    set({ items: get().items.filter((i) => i.id !== id) })
  },
}))

interface ToastOptions {
  description?: string
  action?: { label: string; onClick: () => void }
  duration?: number
}

function make(tone: Tone) {
  return (message: string, opts: ToastOptions = {}) =>
    useToasts.getState().push({ message, tone, description: opts.description, action: opts.action, duration: opts.duration ?? (opts.action ? 6500 : 3800) })
}

export const toast = {
  success: make('success'),
  error: make('error'),
  info: make('info'),
}

const ICON = { success: CircleCheck, error: CircleAlert, info: Info }

export function Toaster() {
  const items = useToasts((s) => s.items)
  const dismiss = useToasts((s) => s.dismiss)
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end lg:px-6"
    >
      {items.map((t) => {
        const Icon = ICON[t.tone]
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="anim-toast pointer-events-auto flex w-full max-w-[400px] items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 text-fg shadow-pop"
          >
            <Icon
              className={cn('mt-0.5 size-[18px] shrink-0', t.tone === 'success' ? 'text-good-ink' : t.tone === 'error' ? 'text-bad-ink' : 'text-primary-ink')}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-snug">{t.message}</p>
              {t.description && <p className="mt-0.5 text-xs text-fg-3">{t.description}</p>}
            </div>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action!.onClick()
                  dismiss(t.id)
                }}
                className="-my-1 rounded-ctl px-2 py-1 text-sm font-semibold text-primary-ink hover:bg-primary-soft"
              >
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Fechar aviso" onClick={() => dismiss(t.id)} className="-mr-1 rounded p-0.5 text-fg-3 hover:text-fg">
              <X className="size-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}

import { useEffect, type ReactNode } from 'react'
import { Logo } from '@/components/icons'
import { Button } from '@/components/ui/Button'
import { appRepository } from '@/data/backend'
import { useFinance } from '@/data/store'
import { startSync } from '@/data/sync/engine'
import { downloadBlob } from '@/lib/export'

/** Inicializa o armazenamento e mostra carregamento/erro antes do app. */
export function Boot({ children }: { children: ReactNode }) {
  const status = useFinance((s) => s.status)
  const error = useFinance((s) => s.error)
  const raw = useFinance((s) => s.rawData)
  useEffect(() => {
    if (status === 'idle') void useFinance.getState().init(appRepository())
  }, [status])
  useEffect(() => {
    if (status !== 'ready') return
    void navigator.storage?.persist?.().catch(() => false)
    void startSync()
  }, [status])
  if (status === 'ready') return <>{children}</>
  if (status === 'error')
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <Logo />
        <p className="max-w-md text-sm text-fg-2">{error}</p>
        {raw != null && (
          <Button variant="secondary" onClick={() => downloadBlob('antiliso-dados-brutos.json', new Blob([JSON.stringify(raw)], { type: 'application/json' }))}>
            Baixar dados brutos
          </Button>
        )}
      </div>
    )
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="anim-fade">
        <Logo />
      </div>
    </div>
  )
}

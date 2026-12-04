import { CloudAlert, CloudCheck, CloudOff, CloudUpload, RefreshCw, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { IconButton } from '@/components/ui/Button'
import { useSync, type SyncView } from '@/data/sync/engine'
import { cn } from '@/lib/utils'

export const SYNC_ROUTE = '/configuracoes?secao=sincronizar'

export interface SyncLook {
  icon: LucideIcon
  label: string
  tone: 'neutral' | 'warn' | 'bad'
  spin?: boolean
}

/** Ícone e texto curto do estado da sincronização (null = sincronização desligada). */
export function syncLook(v: Pick<SyncView, 'phase' | 'status' | 'pending' | 'email'>): SyncLook | null {
  if (v.phase === 'linked') {
    if (v.status === 'syncing') return { icon: RefreshCw, label: 'Sincronizando…', tone: 'neutral', spin: true }
    if (v.status === 'offline') return { icon: CloudOff, label: 'Sem internet · salvo aqui', tone: 'warn' }
    if (v.status === 'error') return { icon: CloudAlert, label: 'Sincronização com problema', tone: 'bad' }
    if (v.pending > 0) return { icon: CloudUpload, label: 'Enviando alterações…', tone: 'neutral' }
    return { icon: CloudCheck, label: 'Sincronizado', tone: 'neutral' }
  }
  if (v.phase === 'choose') return { icon: CloudAlert, label: 'Escolha como sincronizar', tone: 'warn' }
  if (v.phase === 'signin' && v.email) return { icon: CloudAlert, label: 'Entre de novo para sincronizar', tone: 'warn' }
  return null
}

export function useSyncLook(): SyncLook | null {
  const phase = useSync((s) => s.phase)
  const status = useSync((s) => s.status)
  const pending = useSync((s) => s.pending)
  const email = useSync((s) => s.email)
  return syncLook({ phase, status, pending, email })
}

/** Botão da barra superior: aparece só com a sincronização ligada. */
export function SyncButton() {
  const look = useSyncLook()
  const navigate = useNavigate()
  if (!look) return null
  const Icon = look.icon
  return (
    <IconButton label={look.label} title={look.label} onClick={() => navigate(SYNC_ROUTE)} className="relative">
      <Icon className={cn('size-[18px]', look.spin && 'animate-spin [animation-duration:1.4s]')} />
      {look.tone !== 'neutral' && (
        <span aria-hidden className={cn('absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-bg', look.tone === 'bad' ? 'bg-bad' : 'bg-warn')} />
      )}
    </IconButton>
  )
}

import { BellRing, CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { EmptyState } from '@/components/ui/Display'
import { toast } from '@/components/ui/Toast'
import { dismissAlert, restoreAlerts } from '@/data/actions'
import { useFinance } from '@/data/store'
import { useUI } from '@/data/ui'
import type { AlertSeverity } from '@/domain/alerts'
import { useData, useDerived, useToday } from '@/hooks/useFinance'
import { cn } from '@/lib/utils'

const ICON: Record<AlertSeverity, typeof Info> = { critical: CircleAlert, warning: TriangleAlert, info: Info, success: CircleCheck }
const COLOR: Record<AlertSeverity, string> = {
  critical: 'text-bad-ink bg-[color-mix(in_oklab,var(--bad)_13%,transparent)]',
  warning: 'text-warn-ink bg-[color-mix(in_oklab,var(--warn)_15%,transparent)]',
  info: 'text-primary-ink bg-primary-soft',
  success: 'text-good-ink bg-[color-mix(in_oklab,var(--good)_13%,transparent)]',
}

export async function enableBrowserNotifications(): Promise<boolean> {
  if (typeof Notification === 'undefined') {
    toast.error('Este navegador não suporta notificações.')
    return false
  }
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (perm !== 'granted') {
    toast.error('Permissão de notificações negada no navegador.')
    return false
  }
  const s = useFinance.getState()
  s.updateSettings({ notifications: { ...s.data.settings.notifications, browser: true } })
  toast.success('Notificações do navegador ativadas.')
  return true
}

export function AlertsSheet() {
  const open = useUI((s) => s.alertsOpen)
  const setOpen = useUI((s) => s.setAlertsOpen)
  const { alerts } = useDerived()
  const data = useData()
  const today = useToday()
  const navigate = useNavigate()
  const dismissedCount = Object.keys(data.meta.dismissedAlerts).length
  const browserOn = data.settings.notifications.browser
  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Alertas"
      description={alerts.length ? `${alerts.length} ${alerts.length === 1 ? 'aviso ativo' : 'avisos ativos'}` : 'Tudo em dia'}
    >
      {!browserOn && (
        <div className="mb-4 flex items-center gap-3 rounded-ctl border border-line bg-surface-2 px-3 py-2.5">
          <BellRing className="size-4 shrink-0 text-fg-3" aria-hidden />
          <p className="flex-1 text-[12.5px] text-fg-2">Receba avisos de vencimento também fora do app.</p>
          <Button size="sm" variant="soft" onClick={() => void enableBrowserNotifications()}>
            Ativar
          </Button>
        </div>
      )}
      {alerts.length === 0 ? (
        <EmptyState icon={<CircleCheck />} title="Nenhum alerta agora" description="Avisamos aqui sobre faturas e contas perto do vencimento, limites, orçamentos, assinaturas e metas." />
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => {
            const Icon = ICON[a.severity]
            return (
              <li key={a.id} className="flex items-start gap-3 rounded-ctl border border-line p-3">
                <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full', COLOR[a.severity])}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => {
                    setOpen(false)
                    navigate(a.link)
                  }}
                >
                  <span className="block text-[13.5px] font-semibold leading-snug text-fg">{a.title}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-relaxed text-fg-3">{a.message}</span>
                </button>
                <IconButton label="Dispensar alerta" size="sm" onClick={() => dismissAlert(a.id, today)}>
                  <X className="size-4" />
                </IconButton>
              </li>
            )
          })}
        </ul>
      )}
      {dismissedCount > 0 && (
        <button type="button" onClick={restoreAlerts} className="mt-4 text-[12.5px] font-medium text-fg-3 underline-offset-2 hover:text-fg-2 hover:underline">
          Mostrar {dismissedCount} {dismissedCount === 1 ? 'alerta dispensado' : 'alertas dispensados'}
        </button>
      )}
    </Dialog>
  )
}

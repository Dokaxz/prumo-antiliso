import {
  Bell,
  Eye,
  EyeOff,
  HardDrive,
  Menu as MenuIcon,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '@/components/icons'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm } from '@/components/ui/Confirm'
import { Dialog } from '@/components/ui/Dialog'
import { Kbd } from '@/components/ui/Display'
import { toast } from '@/components/ui/Toast'
import { resetAllData } from '@/data/actions'
import { flushNow, useFinance } from '@/data/store'
import { isLinked } from '@/data/sync/engine'
import { useUI } from '@/data/ui'
import { useData, useDerived, useSettings } from '@/hooks/useFinance'
import { cn } from '@/lib/utils'
import { AlertsSheet } from './AlertsSheet'
import { CommandPalette } from './CommandPalette'
import { MOBILE_PRIMARY, NAV_GROUPS, SETTINGS_ITEM, type NavItem } from './nav'
import { PhoneAccessButton } from './PhoneAccess'
import { SYNC_ROUTE, SyncButton, useSyncLook } from './SyncStatus'
import { QuickAddMenu, QuickAddSheet } from './QuickAdd'

function useAutomations() {
  const status = useFinance((s) => s.status)
  const today = useUI((s) => s.today)
  useEffect(() => {
    if (status !== 'ready') return
    const n = useFinance.getState().runAutomations(today)
    if (n > 0) toast.info(`${n} ${n === 1 ? 'lançamento automático registrado' : 'lançamentos automáticos registrados'}`, { description: 'Assinaturas e contas fixas que venceram.' })
  }, [status, today])

  useEffect(() => {
    const tick = () => useUI.getState().refreshToday()
    const onVis = () => {
      if (document.visibilityState === 'visible') tick()
      else void flushNow()
    }
    const id = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', () => void flushNow())
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
}

function useBrowserNotifications() {
  const { alerts } = useDerived()
  const prefs = useSettings().notifications
  const today = useUI((s) => s.today)
  useEffect(() => {
    if (!prefs.browser || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const meta = useFinance.getState().data.meta
    const fresh = alerts.filter((a) => a.severity !== 'success' && !meta.notifiedAlerts[a.id])
    if (!fresh.length) return
    for (const a of fresh.slice(0, 4)) {
      try {
        new Notification(a.title, { body: a.message, tag: a.id, icon: '/favicon.svg' })
      } catch {
        /* alguns navegadores exigem service worker */
      }
    }
    useFinance.getState().updateMeta((m) => {
      const kept = Object.fromEntries(Object.entries(m.notifiedAlerts).filter(([, d]) => d >= today.slice(0, 7)))
      for (const a of fresh) kept[a.id] = today
      return { notifiedAlerts: kept }
    })
  }, [alerts, prefs.browser, today])
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        useUI.getState().setCommandOpen(true)
        return
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      if (e.key === '/') {
        e.preventDefault()
        useUI.getState().setCommandOpen(true)
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault()
        useUI.getState().openSheet({ type: 'transaction', txType: 'expense' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

function NavEntry({ item, collapsed, onNavigate }: { item: NavItem; collapsed?: boolean; onNavigate?: () => void }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex h-9 items-center gap-3 rounded-ctl px-2.5 text-[13.5px] font-medium transition-colors duration-150',
          isActive ? 'bg-surface-2 text-fg' : 'text-fg-2 hover:bg-surface-2/70 hover:text-fg',
          collapsed && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-primary" aria-hidden />}
          <Icon className={cn('size-[18px] shrink-0', isActive ? 'text-primary-ink' : 'text-fg-3 group-hover:text-fg-2')} aria-hidden />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}

function SaveStatus({ collapsed }: { collapsed?: boolean }) {
  const saveState = useFinance((s) => s.saveState)
  const saveError = useFinance((s) => s.saveError)
  const sync = useSyncLook()
  const navigate = useNavigate()
  if (saveState !== 'error' && sync) {
    const Icon = sync.icon
    return (
      <button
        type="button"
        onClick={() => navigate(SYNC_ROUTE)}
        className={cn(
          'flex w-full items-center gap-2 rounded-ctl px-2.5 py-1 text-left text-xs transition-colors hover:bg-surface-2',
          sync.tone === 'bad' ? 'text-bad-ink' : sync.tone === 'warn' ? 'text-warn-ink' : 'text-fg-3',
          collapsed && 'justify-center px-0',
        )}
        title={sync.label}
      >
        <Icon className={cn('size-3.5 shrink-0', sync.spin && 'animate-spin [animation-duration:1.4s]')} aria-hidden />
        {!collapsed && <span className="truncate">{sync.label}</span>}
      </button>
    )
  }
  const Icon = saveState === 'error' ? TriangleAlert : HardDrive
  const label = saveState === 'error' ? 'Falha ao salvar — tentando de novo' : saveState === 'saving' ? 'Salvando…' : 'Salvo neste dispositivo'
  return (
    <div className={cn('flex items-center gap-2 px-2.5 text-xs', saveState === 'error' ? 'text-bad-ink' : 'text-fg-3', collapsed && 'justify-center px-0')} title={saveError ?? label}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {!collapsed && <span className="truncate">{label}</span>}
    </div>
  )
}

function Sidebar() {
  const collapsed = useUI((s) => s.sidebarCollapsed)
  const toggle = useUI((s) => s.toggleSidebar)
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-rail transition-[width] duration-200 ease-out-expo lg:flex',
        collapsed ? 'w-[68px]' : 'w-[244px]',
      )}
    >
      <div className={cn('flex h-14 items-center px-4', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && <Logo />}
        <IconButton label={collapsed ? 'Expandir menu' : 'Recolher menu'} size="sm" onClick={toggle}>
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
        </IconButton>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-2" aria-label="Principal">
        {NAV_GROUPS.map((g, i) => (
          <div key={i} className="space-y-0.5">
            {g.label && !collapsed && <p className="px-2.5 pb-1 text-[11.5px] font-medium text-fg-3">{g.label}</p>}
            {g.label && collapsed && <div className="mx-3 mb-2 h-px bg-line" />}
            {g.items.map((it) => (
              <NavEntry key={it.to} item={it} collapsed={collapsed} />
            ))}
          </div>
        ))}
      </nav>
      <div className="space-y-2 border-t border-line px-3 py-3">
        <NavEntry item={SETTINGS_ITEM} collapsed={collapsed} />
        <SaveStatus collapsed={collapsed} />
      </div>
    </aside>
  )
}

function ThemeToggle() {
  const theme = useSettings().theme
  const update = useFinance((s) => s.updateSettings)
  const dark = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark'
  return (
    <IconButton label={dark ? 'Usar tema claro' : 'Usar tema escuro'} onClick={() => update({ theme: dark ? 'light' : 'dark' })}>
      {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </IconButton>
  )
}

function HideValuesToggle() {
  const hide = useSettings().hideValues
  const update = useFinance((s) => s.updateSettings)
  return (
    <IconButton label={hide ? 'Mostrar valores' : 'Ocultar valores'} onClick={() => update({ hideValues: !hide })} aria-pressed={hide}>
      {hide ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
    </IconButton>
  )
}

function AlertsButton() {
  const { alerts } = useDerived()
  const setOpen = useUI((s) => s.setAlertsOpen)
  const urgent = alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length
  return (
    <IconButton label={`Alertas${alerts.length ? ` (${alerts.length})` : ''}`} onClick={() => setOpen(true)} className="relative">
      <Bell className="size-[18px]" />
      {alerts.length > 0 && (
        <span
          className={cn(
            'tnum absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none ring-2 ring-bg',
            urgent ? 'bg-bad text-white' : 'bg-primary text-primary-fg',
          )}
        >
          {alerts.length > 9 ? '9+' : alerts.length}
        </span>
      )}
    </IconButton>
  )
}

function Topbar() {
  const setCommand = useUI((s) => s.setCommandOpen)
  const setQuick = useUI((s) => s.setQuickAddOpen)
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-2 px-4 md:px-6">
        <div className="lg:hidden">
          <Logo />
        </div>
        <button
          type="button"
          onClick={() => setCommand(true)}
          className="ml-auto hidden h-9 w-full max-w-[380px] items-center gap-2 rounded-ctl border border-line bg-surface px-3 text-[13px] text-fg-3 transition-colors hover:border-line-strong hover:text-fg-2 md:flex lg:ml-0"
        >
          <Search className="size-4" aria-hidden />
          <span>Buscar lançamentos, cartões, faturas…</span>
          <span className="ml-auto flex gap-1">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <IconButton label="Buscar" onClick={() => setCommand(true)} className="md:hidden">
            <Search className="size-[18px]" />
          </IconButton>
          <SyncButton />
          <PhoneAccessButton />
          <HideValuesToggle />
          <span className="hidden sm:inline-flex">
            <ThemeToggle />
          </span>
          <AlertsButton />
          <div className="ml-1 hidden lg:block">
            <QuickAddMenu />
          </div>
          <Button variant="primary" size="sm" icon={<Plus className="size-4" />} className="ml-1 max-md:hidden lg:hidden" onClick={() => setQuick(true)}>
            Novo
          </Button>
        </div>
      </div>
    </header>
  )
}

function MobileNav() {
  const setQuick = useUI((s) => s.setQuickAddOpen)
  const setMore = useUI((s) => s.setMoreOpen)
  const loc = useLocation()
  const primary = MOBILE_PRIMARY
  const inPrimary = primary.some((p) => (p.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(p.to)))
  const item = (p: NavItem) => (
    <NavLink
      key={p.to}
      to={p.to}
      end={p.to === '/'}
      className={({ isActive }) => cn('flex flex-1 flex-col items-center justify-center gap-0.5 pt-1 text-[11px] font-medium', isActive ? 'text-primary-ink' : 'text-fg-3')}
    >
      <p.icon className="size-[21px]" aria-hidden />
      {p.label}
    </NavLink>
  )
  return (
    <nav aria-label="Navegação" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-rail/95 backdrop-blur-md lg:hidden">
      <div className="mx-auto flex h-16 max-w-xl items-stretch px-2">
        {item(primary[0])}
        {item(primary[1])}
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            aria-label="Novo lançamento"
            onClick={() => setQuick(true)}
            className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-fg shadow-[0_8px_20px_-6px_var(--primary)] transition-transform active:scale-95"
          >
            <Plus className="size-6" />
          </button>
        </div>
        {item(primary[2])}
        <button
          type="button"
          onClick={() => setMore(true)}
          className={cn('flex flex-1 flex-col items-center justify-center gap-0.5 pt-1 text-[11px] font-medium', !inPrimary ? 'text-primary-ink' : 'text-fg-3')}
        >
          <MenuIcon className="size-[21px]" aria-hidden />
          Mais
        </button>
      </div>
    </nav>
  )
}

function MoreSheet() {
  const open = useUI((s) => s.moreOpen)
  const setOpen = useUI((s) => s.setMoreOpen)
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Menu" variant="modal" size="sm">
      <div className="space-y-4 pt-1">
        {NAV_GROUPS.map((g, i) => (
          <div key={i}>
            {g.label && <p className="mb-1.5 px-1 text-xs font-medium text-fg-3">{g.label}</p>}
            <div className="grid grid-cols-2 gap-2">
              {g.items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.to === '/'}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cn('flex items-center gap-2.5 rounded-ctl border px-3 py-2.5 text-[13.5px] font-medium', isActive ? 'border-primary bg-primary-soft text-fg' : 'border-line bg-surface-2 text-fg-2')
                  }
                >
                  <it.icon className="size-[18px] text-fg-3" aria-hidden />
                  {it.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
        <NavLink to={SETTINGS_ITEM.to} onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-ctl border border-line bg-surface-2 px-3 py-2.5 text-[13.5px] font-medium text-fg-2">
          <SETTINGS_ITEM.icon className="size-[18px] text-fg-3" aria-hidden />
          {SETTINGS_ITEM.label}
        </NavLink>
        <div className="flex items-center justify-between rounded-ctl border border-line px-3 py-2">
          <span className="text-[13px] text-fg-2">Tema</span>
          <ThemeToggle />
        </div>
      </div>
    </Dialog>
  )
}

function DemoBanner() {
  const demo = useData().meta.demo
  if (!demo) return null
  return (
    <div className="flex items-center justify-center gap-3 border-b border-[color-mix(in_oklab,var(--warn)_35%,transparent)] bg-[color-mix(in_oklab,var(--warn)_12%,var(--bg))] px-4 py-2 text-[12.5px] text-fg">
      <TriangleAlert className="size-4 shrink-0 text-warn-ink" aria-hidden />
      <span>
        <strong className="font-semibold">Modo demonstração:</strong> todos os valores são fictícios.
      </span>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-ctl px-2 py-0.5 font-semibold text-warn-ink underline-offset-2 hover:underline"
        onClick={async () => {
          const ok = await confirm({
            title: 'Apagar dados de demonstração?',
            message: `Todos os dados fictícios serão removidos e você começa do zero com as categorias padrão.${isLinked() ? ' A nuvem e os outros aparelhos conectados também ficam zerados.' : ''}`,
            confirmLabel: 'Apagar e começar',
            tone: 'danger',
          })
          if (ok) {
            await resetAllData()
            toast.success('Pronto! Comece cadastrando sua primeira conta.')
          }
        }}
      >
        <X className="size-3.5" aria-hidden /> Apagar e começar do zero
      </button>
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  useAutomations()
  useBrowserNotifications()
  useShortcuts()
  const loc = useLocation()
  useEffect(() => {
    document.querySelector('main')?.scrollTo?.({ top: 0 })
    window.scrollTo({ top: 0 })
  }, [loc.pathname])
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <DemoBanner />
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pb-28 pt-5 md:px-6 md:pt-7 lg:pb-12">{children}</main>
      </div>
      <MobileNav />
      <MoreSheet />
      <QuickAddSheet />
      <CommandPalette />
      <AlertsSheet />
    </div>
  )
}

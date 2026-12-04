import { lazy, Suspense, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { ErrorBoundary } from '@/components/layout/ErrorBoundary'
import { ThemeController } from '@/components/layout/ThemeController'
import { ConfirmHost } from '@/components/ui/Confirm'
import { Skeleton } from '@/components/ui/Display'
import { Toaster } from '@/components/ui/Toast'
import { SheetHost } from '@/features/SheetHost'
import { Boot } from '@/pages/Boot'
import { Dashboard } from '@/pages/Dashboard'

const Transactions = lazy(() => import('@/pages/Transactions'))
const Accounts = lazy(() => import('@/pages/Accounts'))
const Cards = lazy(() => import('@/pages/Cards'))
const Recurring = lazy(() => import('@/pages/Recurring'))
const Planning = lazy(() => import('@/pages/Planning'))
const Investments = lazy(() => import('@/pages/Investments'))
const Reports = lazy(() => import('@/pages/Reports'))
const CalendarPage = lazy(() => import('@/pages/CalendarPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))
const ImportPage = lazy(() => import('@/pages/ImportPage'))

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

function GuardedRoutes({ children }: { children: ReactNode }) {
  const loc = useLocation()
  return <ErrorBoundary resetKey={loc.pathname}>{children}</ErrorBoundary>
}

export function App() {
  return (
    <HashRouter>
      <ThemeController />
      <Boot>
        <AppShell>
          <GuardedRoutes>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/movimentacoes" element={<Transactions />} />
              <Route path="/contas" element={<Accounts />} />
              <Route path="/cartoes" element={<Cards />} />
              <Route path="/cartoes/:cardId" element={<Cards />} />
              <Route path="/recorrentes" element={<Recurring />} />
              <Route path="/planejamento" element={<Planning />} />
              <Route path="/investimentos" element={<Investments />} />
              <Route path="/relatorios" element={<Reports />} />
              <Route path="/calendario" element={<CalendarPage />} />
              <Route path="/configuracoes" element={<SettingsPage />} />
              <Route path="/importar" element={<ImportPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          </GuardedRoutes>
        </AppShell>
        <SheetHost />
      </Boot>
      <ConfirmHost />
      <Toaster />
    </HashRouter>
  )
}

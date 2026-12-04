import { create } from 'zustand'
import type { CardEntryType, CategoryKind, RecurringKind } from '@/domain/model'
import type { PeriodKind } from '@/domain/periods'
import { todayISO, type ISODate } from '@/lib/dates'

/** Campos comuns levados de um formulário para outro ao trocar a forma de pagamento. */
export interface Draft {
  description?: string
  amount?: number
  date?: string
  notes?: string
  tags?: string[]
}

export type SheetRequest =
  | { type: 'transaction'; id?: string; txType?: 'income' | 'expense'; duplicateOf?: string; accountId?: string; date?: string; draft?: Draft }
  | { type: 'transfer'; id?: string; fromAccountId?: string }
  | { type: 'account'; id?: string }
  | { type: 'card'; id?: string }
  | { type: 'cardEntry'; id?: string; cardId?: string; entryType?: CardEntryType | 'recurring'; refundOf?: string; duplicateOf?: string; draft?: Draft }
  | { type: 'invoicePayment'; cardId: string; invoiceKey?: string; id?: string }
  | { type: 'recurring'; id?: string; kind?: RecurringKind }
  | { type: 'budget'; id?: string }
  | { type: 'goal'; id?: string }
  | { type: 'contribution'; goalId: string }
  | { type: 'investment'; id?: string }
  | { type: 'investmentMovement'; investmentId: string; movementType?: 'contribution' | 'withdrawal' }
  | { type: 'valuation'; investmentId: string }
  | { type: 'category'; id?: string; kind?: CategoryKind }

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key)
    return v == null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

function writeBool(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    /* ignore */
  }
}

interface UIState {
  today: ISODate
  refreshToday(): boolean
  sheet: SheetRequest | null
  openSheet(req: SheetRequest): void
  closeSheet(): void
  commandOpen: boolean
  setCommandOpen(v: boolean): void
  alertsOpen: boolean
  setAlertsOpen(v: boolean): void
  moreOpen: boolean
  setMoreOpen(v: boolean): void
  quickAddOpen: boolean
  setQuickAddOpen(v: boolean): void
  sidebarCollapsed: boolean
  toggleSidebar(): void
  period: { kind: PeriodKind; offset: number }
  setPeriod(p: Partial<{ kind: PeriodKind; offset: number }>): void
}

export const useUI = create<UIState>()((set, get) => ({
  today: todayISO(),
  refreshToday() {
    const t = todayISO()
    if (t !== get().today) {
      set({ today: t })
      return true
    }
    return false
  },
  sheet: null,
  openSheet: (req) => set({ sheet: req, quickAddOpen: false, commandOpen: false, moreOpen: false }),
  closeSheet: () => set({ sheet: null }),
  commandOpen: false,
  setCommandOpen: (v) => set({ commandOpen: v }),
  alertsOpen: false,
  setAlertsOpen: (v) => set({ alertsOpen: v }),
  moreOpen: false,
  setMoreOpen: (v) => set({ moreOpen: v }),
  quickAddOpen: false,
  setQuickAddOpen: (v) => set({ quickAddOpen: v }),
  sidebarCollapsed: readBool('prumo:sidebar', false),
  toggleSidebar() {
    const v = !get().sidebarCollapsed
    writeBool('prumo:sidebar', v)
    set({ sidebarCollapsed: v })
  },
  period: { kind: 'month', offset: 0 },
  setPeriod: (p) => set({ period: { ...get().period, ...p } }),
}))

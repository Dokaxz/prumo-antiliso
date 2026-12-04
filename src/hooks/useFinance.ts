import { useMemo } from 'react'
import { useFinance } from '@/data/store'
import { useUI } from '@/data/ui'
import { derive, type Derived } from '@/domain/derive'
import type { AppData, Settings } from '@/domain/model'
import type { ISODate } from '@/lib/dates'

export function useData(): AppData {
  return useFinance((s) => s.data)
}

export function useSettings(): Settings {
  return useFinance((s) => s.data.settings)
}

export function useToday(): ISODate {
  return useUI((s) => s.today)
}

/** Dados derivados (saldos, faturas, alertas...) memorizados por versão do documento. */
export function useDerived(): Derived {
  const data = useData()
  const today = useToday()
  return useMemo(() => derive(data, today), [data, today])
}

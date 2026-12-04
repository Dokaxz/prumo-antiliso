import { create } from 'zustand'
import { createEmptyData } from '@/domain/defaults'
import {
  COLLECTIONS,
  parseAppData,
  SCHEMA_VERSION,
  type AppData,
  type CollectionKey,
  type EntityOf,
  type ID,
  type Meta,
  type Settings,
} from '@/domain/model'
import { materializeRecurrings } from '@/domain/recurring'
import { setDatePattern, type ISODate } from '@/lib/dates'
import { setActiveCurrency } from '@/lib/money'
import { nowStamp } from '@/lib/utils'
import { emptyChangeSet, isEmptyChangeSet, type ChangeSet, type Repository } from './repository'

type Entity = { id: ID }

/** Alteração atômica: entidades a gravar e ids a excluir, por coleção. */
export interface Patch {
  upserts?: Partial<{ [K in CollectionKey]: EntityOf<K>[] }>
  deletes?: Partial<Record<CollectionKey, ID[]>>
}

export function isEmptyPatch(p: Patch): boolean {
  const u = Object.values(p.upserts ?? {}).some((a) => (a as unknown[] | undefined)?.length)
  const d = Object.values(p.deletes ?? {}).some((a) => a?.length)
  return !u && !d
}

interface FinanceState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  rawData: unknown
  data: AppData
  repo: Repository | null
  saveState: 'idle' | 'saving' | 'error'
  saveError: string | null
  lastSavedAt: string | null
  init(repo: Repository): Promise<void>
  /** Aplica a alteração e devolve a alteração inversa (para "Desfazer"). */
  apply(patch: Patch): Patch
  updateSettings(patch: Partial<Settings>): void
  updateMeta(patch: Partial<Meta> | ((m: Meta) => Partial<Meta>)): void
  /**
   * Troca o documento inteiro. Sem opções é uma troca feita pelo usuário (backup, demonstração,
   * apagar tudo) e, com a sincronização ligada, substitui também a nuvem. `fromCloud` aplica
   * dados que vieram da nuvem: grava só aqui e preserva as alterações locais pendentes.
   */
  replaceAll(data: AppData, opts?: { fromCloud?: boolean }): Promise<void>
  runAutomations(today: ISODate): number
}

let pending: ChangeSet = emptyChangeSet()
let saving = false
let retryTimer: ReturnType<typeof setTimeout> | undefined

function mark(col: CollectionKey, id: ID, kind: 'upserts' | 'deletes') {
  const other = kind === 'upserts' ? 'deletes' : 'upserts'
  pending[other][col]?.delete(id)
  let set = pending[kind][col]
  if (!set) {
    set = new Set()
    pending[kind][col] = set
  }
  set.add(id)
}

function mergeBack(changes: ChangeSet) {
  pending.full ||= changes.full
  pending.localOnly ||= changes.localOnly
  pending.settings ||= changes.settings
  pending.meta ||= changes.meta
  for (const kind of ['upserts', 'deletes'] as const) {
    for (const [col, ids] of Object.entries(changes[kind]) as [CollectionKey, Set<ID>][]) {
      for (const id of ids) if (!pending[kind === 'upserts' ? 'deletes' : 'upserts'][col]?.has(id)) mark(col, id, kind)
    }
  }
}

async function flush(): Promise<void> {
  if (saving) return
  const { repo } = useFinance.getState()
  if (!repo || isEmptyChangeSet(pending)) return
  saving = true
  const changes = pending
  pending = emptyChangeSet()
  useFinance.setState({ saveState: 'saving' })
  let failed = false
  try {
    await repo.save(useFinance.getState().data, changes)
    useFinance.setState({ saveState: 'idle', saveError: null, lastSavedAt: nowStamp() })
  } catch (err) {
    failed = true
    mergeBack(changes)
    useFinance.setState({ saveState: 'error', saveError: err instanceof Error ? err.message : String(err) })
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => void flush(), 4000)
  } finally {
    saving = false
    if (!failed && !isEmptyChangeSet(pending)) void flush()
  }
}

/** Alterações locais ainda não entregues ao repositório (somente leitura). */
export function peekPending(): ChangeSet {
  return pending
}

/** Espera terminar a gravação em andamento e o que estiver pendente (desiste após ~1 s). */
export async function settle(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (!saving && isEmptyChangeSet(pending)) return
    if (!saving) await flush()
    else await new Promise((r) => setTimeout(r, 25))
  }
}

/** Força a gravação imediata (ex.: antes de fechar a aba). */
export function flushNow(): Promise<void> {
  return flush()
}

function writeBoot(settings: Settings) {
  try {
    localStorage.setItem('prumo:boot', JSON.stringify({ theme: settings.theme, primary: settings.primaryColor, mono: settings.monochrome }))
  } catch {
    /* sem localStorage */
  }
}

function applySettingsEffects(settings: Settings) {
  setActiveCurrency(settings.currency)
  setDatePattern(settings.dateFormat)
  writeBoot(settings)
}

/** Ponto de extensão para migrações de versões futuras do documento. */
function migrate(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const doc = raw as { version?: number }
  if (!doc.version) doc.version = SCHEMA_VERSION
  return doc
}

export const useFinance = create<FinanceState>()((set, get) => ({
  status: 'idle',
  error: null,
  rawData: null,
  data: createEmptyData(),
  repo: null,
  saveState: 'idle',
  saveError: null,
  lastSavedAt: null,

  async init(repo) {
    set({ status: 'loading', repo, error: null })
    pending = emptyChangeSet()
    try {
      const raw = await repo.load()
      let data: AppData
      if (raw == null) {
        data = createEmptyData()
        pending.localOnly = true
      } else {
        try {
          data = parseAppData(migrate(raw))
        } catch (err) {
          set({ status: 'error', rawData: raw, error: 'Os dados salvos não passaram na validação. Nada foi apagado.' })
          console.error(err)
          return
        }
      }
      applySettingsEffects(data.settings)
      set({ data, status: 'ready' })
      void flush()
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
    }
  },

  apply(patch) {
    const data = get().data
    const next = { ...data } as AppData
    const inverse: Required<Patch> = { upserts: {}, deletes: {} }
    let touched = false
    for (const col of COLLECTIONS) {
      const ups = (patch.upserts?.[col] ?? []) as Entity[]
      const dels = patch.deletes?.[col] ?? []
      if (!ups.length && !dels.length) continue
      touched = true
      const current = data[col] as Entity[]
      let list = current.slice()
      const index = new Map(list.map((e, i) => [e.id, i]))
      const invUps: Entity[] = []
      const invDels: ID[] = []
      for (const e of ups) {
        const i = index.get(e.id)
        if (i !== undefined) {
          invUps.push(list[i])
          list[i] = e
        } else {
          invDels.push(e.id)
          index.set(e.id, list.length)
          list.push(e)
        }
        mark(col, e.id, 'upserts')
      }
      if (dels.length) {
        const del = new Set(dels)
        list = list.filter((e) => {
          if (!del.has(e.id)) return true
          invUps.push(e)
          mark(col, e.id, 'deletes')
          return false
        })
      }
      ;(next as unknown as Record<CollectionKey, Entity[]>)[col] = list
      if (invUps.length) (inverse.upserts as Record<string, Entity[]>)[col] = invUps
      if (invDels.length) inverse.deletes[col] = invDels
    }
    if (!touched) return inverse
    next.meta = { ...data.meta, updatedAt: nowStamp() }
    pending.meta = true
    set({ data: next })
    void flush()
    return inverse
  },

  updateSettings(patch) {
    const data = get().data
    const settings = { ...data.settings, ...patch }
    applySettingsEffects(settings)
    pending.settings = true
    set({ data: { ...data, settings, meta: { ...data.meta, updatedAt: nowStamp() } } })
    void flush()
  },

  updateMeta(patch) {
    const data = get().data
    const p = typeof patch === 'function' ? patch(data.meta) : patch
    pending.meta = true
    set({ data: { ...data, meta: { ...data.meta, ...p, updatedAt: nowStamp() } } })
    void flush()
  },

  async replaceAll(input, opts) {
    const data = parseAppData(input)
    applySettingsEffects(data.settings)
    if (opts?.fromCloud) {
      pending.localOnly = true
    } else {
      pending = emptyChangeSet()
      pending.full = true
    }
    set({ data })
    await flush()
  },

  runAutomations(today) {
    const data = get().data
    const rec = materializeRecurrings(data, today)
    const patch: Patch = {
      upserts: {
        transactions: rec.transactions,
        cardEntries: rec.cardEntries,
        recurrings: rec.recurrings,
      },
    }
    if (isEmptyPatch(patch)) return 0
    get().apply(patch)
    return rec.transactions.length + rec.cardEntries.length
  },
}))

/** Atalho para ler o documento atual fora de componentes. */
export function getData(): AppData {
  return useFinance.getState().data
}

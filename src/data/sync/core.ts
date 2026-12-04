import { defaultCategories } from '@/domain/defaults'
import {
  COLLECTIONS,
  MetaSchema,
  normalizeWidgets,
  SettingsSchema,
  type AppData,
  type Category,
  type CollectionKey,
  type EntityOf,
  type ID,
  type Meta,
  type Settings,
} from '@/domain/model'
import { normalize } from '@/lib/utils'
import type { ChangeSet } from '../repository'
import { fromRow, PUSH_ORDER, TABLES, toRow, type Row } from './mapping'
import type { RemoteStore } from './remote'
import { SyncError } from './remote'

/**
 * Regras puras da sincronização (sem rede, sem React): fila de envio, comparação,
 * mistura de dados da nuvem com os locais e envio em lotes.
 */

type Entity = { id: ID }
export type IdSets = Partial<Record<CollectionKey, Set<ID>>>
export type Collections = { [K in CollectionKey]: EntityOf<K>[] }

// ---------------------------------------------------------------------------
// Fila de envio (outbox)
// ---------------------------------------------------------------------------

export interface Outbox {
  /** Troca completa feita neste aparelho (backup, apagar tudo, demonstração): a nuvem vira cópia daqui. */
  replace: boolean
  upserts: IdSets
  deletes: IdSets
  files: Set<ID>
  fileDeletes: Set<ID>
}

export interface StoredOutbox {
  replace: boolean
  upserts: Partial<Record<CollectionKey, ID[]>>
  deletes: Partial<Record<CollectionKey, ID[]>>
  files: ID[]
  fileDeletes: ID[]
}

export function emptyOutbox(): Outbox {
  return { replace: false, upserts: {}, deletes: {}, files: new Set(), fileDeletes: new Set() }
}

function size(sets: IdSets): number {
  let n = 0
  for (const s of Object.values(sets)) n += s?.size ?? 0
  return n
}

/** Quantidade de alterações de dados aguardando envio. */
export function outboxCount(o: Outbox): number {
  return (o.replace ? 1 : 0) + size(o.upserts) + size(o.deletes)
}

export function hasEntityChanges(o: Outbox): boolean {
  return o.replace || size(o.upserts) > 0 || size(o.deletes) > 0
}

function markId(o: Outbox, col: CollectionKey, id: ID, kind: 'upserts' | 'deletes') {
  if (o.replace) return
  const other = kind === 'upserts' ? 'deletes' : 'upserts'
  o[other][col]?.delete(id)
  let set = o[kind][col]
  if (!set) {
    set = new Set()
    o[kind][col] = set
  }
  set.add(id)
}

/** Registra na fila as alterações que o app acabou de gravar localmente. */
export function recordChanges(o: Outbox, c: ChangeSet): void {
  if (c.full) {
    o.replace = true
    o.upserts = {}
    o.deletes = {}
    return
  }
  for (const kind of ['upserts', 'deletes'] as const) {
    for (const [col, ids] of Object.entries(c[kind]) as [CollectionKey, Set<ID>][]) {
      for (const id of ids) markId(o, col, id, kind)
    }
  }
}

/** Devolve à fila o que falhou no envio, sem passar por cima do que mudou depois. */
export function restoreOutbox(current: Outbox, failed: Outbox): Outbox {
  const out = emptyOutbox()
  out.replace = failed.replace || current.replace
  for (const src of [failed, current]) {
    for (const kind of ['upserts', 'deletes'] as const) {
      for (const [col, ids] of Object.entries(src[kind]) as [CollectionKey, Set<ID>][]) {
        for (const id of ids) markId(out, col, id, kind)
      }
    }
    for (const id of src.files) {
      out.fileDeletes.delete(id)
      out.files.add(id)
    }
    for (const id of src.fileDeletes) {
      out.files.delete(id)
      out.fileDeletes.add(id)
    }
  }
  return out
}

export function serializeOutbox(o: Outbox): StoredOutbox {
  const conv = (sets: IdSets) => {
    const r: Partial<Record<CollectionKey, ID[]>> = {}
    for (const [col, ids] of Object.entries(sets) as [CollectionKey, Set<ID>][]) if (ids.size) r[col] = [...ids]
    return r
  }
  return { replace: o.replace, upserts: conv(o.upserts), deletes: conv(o.deletes), files: [...o.files], fileDeletes: [...o.fileDeletes] }
}

export function deserializeOutbox(s: Partial<StoredOutbox> | null | undefined): Outbox {
  const o = emptyOutbox()
  if (!s) return o
  o.replace = Boolean(s.replace)
  for (const kind of ['upserts', 'deletes'] as const) {
    for (const [col, ids] of Object.entries(s[kind] ?? {}) as [CollectionKey, ID[]][]) {
      if ((COLLECTIONS as readonly string[]).includes(col) && Array.isArray(ids)) o[kind][col] = new Set(ids)
    }
  }
  o.files = new Set(s.files ?? [])
  o.fileDeletes = new Set(s.fileDeletes ?? [])
  return o
}

export function unionIds(...all: IdSets[]): IdSets {
  const out: IdSets = {}
  for (const sets of all) {
    for (const [col, ids] of Object.entries(sets) as [CollectionKey, Set<ID>][]) {
      if (!ids?.size) continue
      const s = (out[col] ??= new Set())
      for (const id of ids) s.add(id)
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Comparação e assinaturas
// ---------------------------------------------------------------------------

/** JSON com chaves ordenadas (o jsonb do Postgres reordena as chaves). */
export function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null'
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
    .join(',')}}`
}

/** Preferências de cada aparelho: não viajam entre o PC e o celular. */
export const DEVICE_SETTINGS = ['theme', 'hideValues', 'reduceMotion'] as const

export function settingsSig(s: Settings | null | undefined): string | null {
  if (!s) return null
  const c: Record<string, unknown> = { ...s }
  for (const k of DEVICE_SETTINGS) delete c[k]
  return stable(c)
}

export function metaSig(m: Meta | null | undefined): string | null {
  if (!m) return null
  const c: Record<string, unknown> = { ...m }
  delete c.updatedAt
  delete c.createdAt
  return stable(c)
}

export function withDeviceSettings(remote: Settings, local: Settings): Settings {
  const out = { ...remote } as Record<string, unknown>
  for (const k of DEVICE_SETTINGS) out[k] = local[k]
  return out as Settings
}

const minStr = (a: string, b: string) => (a < b ? a : b)
const maxStr = (a: string, b: string) => (a > b ? a : b)

/** Junta os metadados: alertas dispensados/avisados dos dois lados. */
export function mergeMeta(local: Meta, remote: Meta | null): Meta {
  if (!remote) return local
  return {
    createdAt: minStr(local.createdAt, remote.createdAt),
    updatedAt: maxStr(local.updatedAt, remote.updatedAt),
    demo: remote.demo,
    onboarded: local.onboarded || remote.onboarded,
    dismissedAlerts: { ...remote.dismissedAlerts, ...local.dismissedAlerts },
    notifiedAlerts: { ...remote.notifiedAlerts, ...local.notifiedAlerts },
  }
}

/** Mesmo conteúdo (ignora ordem das listas e a hora da última alteração). */
export function sameData(a: AppData, b: AppData): boolean {
  for (const col of COLLECTIONS) {
    const la = a[col] as Entity[]
    const lb = b[col] as Entity[]
    if (la.length !== lb.length) return false
    const map = new Map(lb.map((e) => [e.id, e]))
    for (const e of la) {
      const o = map.get(e.id)
      if (!o || stable(o) !== stable(e)) return false
    }
  }
  return stable(a.settings) === stable(b.settings) && metaSig(a.meta) === metaSig(b.meta)
}

// ---------------------------------------------------------------------------
// Dados significativos e contagens
// ---------------------------------------------------------------------------

const catKey = (c: Pick<Category, 'kind' | 'name'>) => `${c.kind}:${normalize(c.name)}`

/** Tem algo além das categorias padrão? (decide se é preciso perguntar no primeiro login) */
export function hasMeaningfulData(c: Collections): boolean {
  for (const col of COLLECTIONS) if (col !== 'categories' && c[col].length > 0) return true
  const defaults = new Set(defaultCategories().map(catKey))
  return c.categories.some((cat) => !defaults.has(catKey(cat)))
}

export interface DataCounts {
  movements: number
  accounts: number
  cards: number
  other: number
}

export function countData(c: Collections): DataCounts {
  return {
    movements: c.transactions.length + c.transfers.length + c.cardEntries.length + c.invoicePayments.length,
    accounts: c.accounts.length,
    cards: c.cards.length,
    other: c.recurrings.length + c.budgets.length + c.goals.length + c.investments.length,
  }
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

export interface RemoteSnapshot {
  rev: string | null
  collections: Collections
  /** Linhas da nuvem que não passaram na validação: a versão local é preservada. */
  invalid: IdSets
  settings: Settings | null
  meta: Meta | null
}

function parseSettings(v: unknown): Settings | null {
  if (!v || typeof v !== 'object' || Object.keys(v).length === 0) return null
  const r = SettingsSchema.safeParse(v)
  if (!r.success) return null
  r.data.dashboard = normalizeWidgets(r.data.dashboard)
  return r.data
}

function parseMeta(v: unknown): Meta | null {
  if (!v || typeof v !== 'object' || Object.keys(v).length === 0) return null
  const r = MetaSchema.safeParse(v)
  return r.success ? r.data : null
}

/** Baixa tudo da conta. A revisão é lida antes das tabelas (se mudar no meio, o próximo ciclo baixa de novo). */
export async function downloadSnapshot(remote: RemoteStore, knownRev?: string | null): Promise<RemoteSnapshot> {
  const rev = knownRev !== undefined ? knownRev : await remote.getRevision()
  const [settingsRow, ...tables] = await Promise.all([remote.getSettings(), ...COLLECTIONS.map((col) => remote.selectAll(TABLES[col]))])
  const collections = {} as Record<CollectionKey, Entity[]>
  const invalid: IdSets = {}
  COLLECTIONS.forEach((col, i) => {
    const list: Entity[] = []
    for (const row of tables[i]) {
      const parsed = fromRow(col, row)
      if (parsed.ok) list.push(parsed.entity as Entity)
      else if (parsed.id) (invalid[col] ??= new Set()).add(parsed.id)
    }
    collections[col] = list
  })
  return {
    rev,
    collections: collections as unknown as Collections,
    invalid,
    settings: parseSettings(settingsRow?.settings),
    meta: parseMeta(settingsRow?.meta),
  }
}

// ---------------------------------------------------------------------------
// Mistura
// ---------------------------------------------------------------------------

function buildData(local: AppData, collections: Record<CollectionKey, Entity[]>, settings: Settings, meta: Meta): AppData {
  return { version: local.version, ...(collections as unknown as Collections), settings, meta }
}

/** Escolha "usar os dados da nuvem": troca tudo pelo que está na conta. */
export function fromSnapshot(local: AppData, snap: RemoteSnapshot): AppData {
  const settings = snap.settings ? withDeviceSettings(snap.settings, local.settings) : local.settings
  return buildData(local, snap.collections as unknown as Record<CollectionKey, Entity[]>, settings, mergeMeta(local.meta, snap.meta))
}

/**
 * Ciclo normal: a nuvem é a referência, mas o que mudou aqui e ainda não foi enviado
 * (`pending`) prevalece. Itens locais que sumiram da nuvem foram apagados em outro aparelho.
 */
export function mergeRemote(
  local: AppData,
  snap: RemoteSnapshot,
  pending: { upserts: IdSets; deletes: IdSets },
  settingsDirty: boolean,
): AppData {
  const out = {} as Record<CollectionKey, Entity[]>
  for (const col of COLLECTIONS) {
    const ups = pending.upserts[col]
    const dels = pending.deletes[col]
    const bad = snap.invalid[col]
    const mine = local[col] as Entity[]
    const localById = new Map(mine.map((e) => [e.id, e]))
    const list: Entity[] = []
    const seen = new Set<ID>()
    for (const e of snap.collections[col] as Entity[]) {
      seen.add(e.id)
      if (dels?.has(e.id)) continue
      const l = localById.get(e.id)
      list.push(ups?.has(e.id) && l ? l : e)
    }
    for (const e of mine) {
      if (seen.has(e.id)) continue
      if (ups?.has(e.id) || bad?.has(e.id)) list.push(e)
    }
    out[col] = list
  }
  const settings = !settingsDirty && snap.settings ? withDeviceSettings(snap.settings, local.settings) : local.settings
  return buildData(local, out, settings, mergeMeta(local.meta, snap.meta))
}

type WithCategory = { categoryId?: ID | null }

/**
 * Escolha "juntar os dois": tudo da nuvem + o que só existe aqui. Categorias com o mesmo
 * nome e tipo viram uma só (os lançamentos locais passam a apontar para a da nuvem).
 * Devolve os ids que precisam subir.
 */
export function mergeUnion(local: AppData, snap: RemoteSnapshot): { data: AppData; push: IdSets } {
  const remoteIds = {} as Record<CollectionKey, Set<ID>>
  for (const col of COLLECTIONS) remoteIds[col] = new Set((snap.collections[col] as Entity[]).map((e) => e.id))
  const byKey = new Map(snap.collections.categories.map((c) => [catKey(c), c.id]))
  const remap = new Map<ID, ID>()
  for (const c of local.categories) {
    if (remoteIds.categories.has(c.id)) continue
    const target = byKey.get(catKey(c))
    if (target) remap.set(c.id, target)
  }
  const remoteBudgetCats = new Set(snap.collections.budgets.map((b) => b.categoryId ?? '__total__'))
  const out = {} as Record<CollectionKey, Entity[]>
  const push: IdSets = {}
  for (const col of COLLECTIONS) {
    const list = [...(snap.collections[col] as Entity[])]
    for (const e of local[col] as Entity[]) {
      if (remoteIds[col].has(e.id)) continue
      if (col === 'categories' && remap.has(e.id)) continue
      let ent = e
      const cat = (e as WithCategory).categoryId
      if (cat && remap.has(cat)) ent = { ...e, categoryId: remap.get(cat) } as Entity
      if (col === 'budgets' && remoteBudgetCats.has((ent as WithCategory).categoryId ?? '__total__')) continue
      list.push(ent)
      ;(push[col] ??= new Set()).add(ent.id)
    }
    out[col] = list
  }
  const settings = snap.settings ? withDeviceSettings(snap.settings, local.settings) : local.settings
  return { data: buildData(local, out, settings, mergeMeta(local.meta, snap.meta)), push }
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

export interface Rejected {
  table: string
  id: string
  message: string
}

const UPSERT_CHUNK = 500
const DELETE_CHUNK = 100

function chunks<T>(list: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n))
  return out
}

/** Envia em lotes; se o banco recusar um lote, divide até isolar a linha problemática. */
async function upsertRows(remote: RemoteStore, table: string, rows: Row[], rejected: Rejected[]): Promise<void> {
  const send = async (part: Row[]): Promise<void> => {
    try {
      await remote.upsert(table, part)
    } catch (err) {
      if (!(err instanceof SyncError) || err.kind !== 'data') throw err
      if (part.length === 1) {
        rejected.push({ table, id: String(part[0].id), message: err.message })
        return
      }
      const mid = Math.ceil(part.length / 2)
      await send(part.slice(0, mid))
      await send(part.slice(mid))
    }
  }
  for (const part of chunks(rows, UPSERT_CHUNK)) await send(part)
}

/** Envia as alterações da fila: cadastros antes dos lançamentos; exclusões no sentido inverso. */
export async function pushEntities(remote: RemoteStore, data: AppData, upserts: IdSets, deletes: IdSets): Promise<Rejected[]> {
  const rejected: Rejected[] = []
  for (const col of PUSH_ORDER) {
    const ids = upserts[col]
    if (!ids?.size) continue
    const byId = new Map((data[col] as Entity[]).map((e) => [e.id, e]))
    const rows: Row[] = []
    for (const id of ids) {
      const e = byId.get(id)
      if (e) rows.push(toRow(col, e as EntityOf<typeof col>, remote.userId))
    }
    if (rows.length) await upsertRows(remote, TABLES[col], rows, rejected)
  }
  for (const col of [...PUSH_ORDER].reverse()) {
    const ids = deletes[col]
    if (!ids?.size) continue
    for (const part of chunks([...ids], DELETE_CHUNK)) await remote.remove(TABLES[col], part)
  }
  return rejected
}

/** A nuvem vira cópia exata deste aparelho (envia tudo e apaga o que sobrar lá). */
export async function pushReplace(remote: RemoteStore, data: AppData): Promise<Rejected[]> {
  const rejected: Rejected[] = []
  for (const col of PUSH_ORDER) {
    const rows = (data[col] as Entity[]).map((e) => toRow(col, e as EntityOf<typeof col>, remote.userId))
    if (rows.length) await upsertRows(remote, TABLES[col], rows, rejected)
  }
  for (const col of [...PUSH_ORDER].reverse()) {
    const keep = new Set((data[col] as Entity[]).map((e) => e.id))
    const extra = (await remote.selectIds(TABLES[col])).filter((id) => !keep.has(id))
    for (const part of chunks(extra, DELETE_CHUNK)) await remote.remove(TABLES[col], part)
  }
  return rejected
}

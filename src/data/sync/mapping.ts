import { ENTITY_SCHEMAS, type CollectionKey, type EntityOf, type ID } from '@/domain/model'

/**
 * Tradução entre as coleções do app (camelCase, zod) e as tabelas do Supabase (snake_case).
 * As colunas saem das próprias chaves dos schemas zod — um teste confere que batem com
 * supabase/schema.sql, então um campo novo no modelo exige a coluna correspondente.
 */

export type Row = Record<string, unknown>

export const TABLES: Record<CollectionKey, string> = {
  accounts: 'accounts',
  categories: 'categories',
  transactions: 'transactions',
  transfers: 'transfers',
  cards: 'credit_cards',
  cardEntries: 'card_entries',
  invoicePayments: 'invoice_payments',
  recurrings: 'recurrings',
  budgets: 'budgets',
  goals: 'goals',
  goalContributions: 'goal_contributions',
  investments: 'investments',
  investmentMovements: 'investment_movements',
  investmentValuations: 'investment_valuations',
}

/** Ordem de envio: cadastros antes dos lançamentos que apontam para eles (exclusões no sentido inverso). */
export const PUSH_ORDER: CollectionKey[] = [
  'accounts',
  'categories',
  'cards',
  'investments',
  'goals',
  'recurrings',
  'budgets',
  'transactions',
  'transfers',
  'cardEntries',
  'invoicePayments',
  'goalContributions',
  'investmentMovements',
  'investmentValuations',
]

export function toSnake(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
}

const keysCache = new Map<CollectionKey, string[]>()
const nullableCache = new Map<CollectionKey, Set<string>>()

/** Campos do modelo (na ordem do schema). */
export function fieldsOf(col: CollectionKey): string[] {
  let keys = keysCache.get(col)
  if (!keys) {
    keys = Object.keys(ENTITY_SCHEMAS[col].shape)
    keysCache.set(col, keys)
  }
  return keys
}

/** Campos em que `null` tem significado (ex.: orçamento sem categoria = orçamento total). */
function nullableFields(col: CollectionKey): Set<string> {
  let set = nullableCache.get(col)
  if (!set) {
    const shape = ENTITY_SCHEMAS[col].shape as Record<string, { safeParse(v: unknown): { success: boolean } }>
    set = new Set(Object.keys(shape).filter((k) => shape[k].safeParse(null).success))
    nullableCache.set(col, set)
  }
  return set
}

function validStamp(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

/** Entidade do app → linha da tabela (todas as colunas presentes; ausentes viram null). */
export function toRow<K extends CollectionKey>(col: K, entity: EntityOf<K>, userId: string): Row {
  const src = entity as unknown as Record<string, unknown>
  const row: Row = { user_id: userId }
  for (const key of fieldsOf(col)) {
    const v = src[key]
    row[toSnake(key)] = v === undefined ? null : v
  }
  row.created_at = validStamp(src.createdAt) ?? new Date().toISOString()
  return row
}

export type ParsedRow<K extends CollectionKey> = { ok: true; entity: EntityOf<K> } | { ok: false; id: ID | null; error: string }

/** Linha da tabela → entidade validada pelo zod (null vira campo ausente, salvo onde null é válido). */
export function fromRow<K extends CollectionKey>(col: K, row: Row): ParsedRow<K> {
  const nullable = nullableFields(col)
  const obj: Record<string, unknown> = {}
  for (const key of fieldsOf(col)) {
    const v = row[toSnake(key)]
    if (v === null || v === undefined) {
      if (v === null && nullable.has(key)) obj[key] = null
      continue
    }
    obj[key] = v
  }
  const stamp = validStamp(obj.createdAt)
  if (stamp) obj.createdAt = stamp
  const parsed = ENTITY_SCHEMAS[col].safeParse(obj)
  if (parsed.success) return { ok: true, entity: parsed.data as EntityOf<K> }
  return { ok: false, id: typeof row.id === 'string' ? row.id : null, error: parsed.error.issues[0]?.message ?? 'inválido' }
}

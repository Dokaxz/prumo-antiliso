import type { AppData, CollectionKey, ID } from '@/domain/model'

/** Conjunto de alterações pendentes de persistência (usado por repositórios incrementais). */
export interface ChangeSet {
  full: boolean
  upserts: Partial<Record<CollectionKey, Set<ID>>>
  deletes: Partial<Record<CollectionKey, Set<ID>>>
  settings: boolean
  meta: boolean
  /**
   * Regravação completa que fica só neste aparelho: dados que acabaram de chegar da nuvem
   * ou documento novo vazio. A sincronização não reenvia nada disso.
   */
  localOnly: boolean
}

export function emptyChangeSet(): ChangeSet {
  return { full: false, upserts: {}, deletes: {}, settings: false, meta: false, localOnly: false }
}

export function isEmptyChangeSet(c: ChangeSet): boolean {
  return (
    !c.full &&
    !c.localOnly &&
    !c.settings &&
    !c.meta &&
    Object.values(c.upserts).every((s) => !s || s.size === 0) &&
    Object.values(c.deletes).every((s) => !s || s.size === 0)
  )
}

export interface StoredFile {
  blob: Blob
  name: string
  type: string
}

/**
 * Camada de armazenamento. A aplicação inteira fala apenas com esta interface:
 *  - LocalRepository: IndexedDB no navegador (padrão, funciona offline);
 *  - SupabaseRepository: PostgreSQL + Auth + Storage (quando configurado).
 */
export interface Repository {
  kind: 'local' | 'supabase'
  label: string
  load(): Promise<unknown | null>
  save(data: AppData, changes: ChangeSet): Promise<void>
  clear(): Promise<void>
  putFile(id: string, file: StoredFile): Promise<void>
  getFile(id: string): Promise<StoredFile | null>
  deleteFile(id: string): Promise<void>
  listFileIds(): Promise<string[]>
}

import type { StoredFile } from '../repository'
import type { Row } from './mapping'

/**
 * Tipos de falha da sincronização. Cada um tem um tratamento:
 *  - offline: tenta de novo quando a internet voltar;
 *  - auth: sessão vencida → pedir login de novo (nada local se perde);
 *  - schema: tabelas não criadas no Supabase → orientar a rodar o SQL;
 *  - data: uma linha recusada pelo banco → ela é separada e o resto segue;
 *  - storage: anexos (não bloqueia o resto);
 *  - server: erro temporário do servidor → tenta de novo depois.
 */
export type SyncErrorKind = 'offline' | 'auth' | 'schema' | 'data' | 'storage' | 'server'

export class SyncError extends Error {
  readonly kind: SyncErrorKind
  readonly detail?: string
  constructor(kind: SyncErrorKind, message: string, detail?: string) {
    super(message)
    this.name = 'SyncError'
    this.kind = kind
    this.detail = detail
  }
}

export function asSyncError(err: unknown): SyncError {
  if (err instanceof SyncError) return err
  const msg = err instanceof Error ? err.message : String(err)
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return new SyncError('offline', 'Sem conexão com a internet.')
  return new SyncError('server', msg || 'Erro desconhecido na sincronização.')
}

export interface RemoteSettings {
  settings: unknown
  meta: unknown
  rev: string | null
}

export interface RevisionExtra {
  settings?: unknown
  meta?: unknown
}

/** O que a sincronização precisa do servidor. Implementado pelo Supabase e, nos testes, em memória. */
export interface RemoteStore {
  readonly userId: string
  selectAll(table: string): Promise<Row[]>
  selectIds(table: string): Promise<string[]>
  upsert(table: string, rows: Row[]): Promise<void>
  remove(table: string, ids: string[]): Promise<void>
  /** Marcador que muda a cada envio de qualquer aparelho (null se ainda não existe). */
  getRevision(): Promise<string | null>
  getSettings(): Promise<RemoteSettings | null>
  /** Grava a nova revisão só se a atual ainda for `expected` (evita perder envios simultâneos). */
  casRevision(expected: string, rev: string, extra: RevisionExtra): Promise<boolean>
  /** Grava a revisão sem conferir (cria a linha se preciso). */
  forceRevision(rev: string, extra: RevisionExtra): Promise<void>
  uploadFile(id: string, file: StoredFile): Promise<void>
  downloadFile(id: string): Promise<StoredFile | null>
  deleteFiles(ids: string[]): Promise<void>
}

// ---------------------------------------------------------------------------
// Banco em memória (testes e simulação de vários aparelhos)
// ---------------------------------------------------------------------------

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export class MemoryDatabase {
  tables = new Map<string, Map<string, Row>>()
  settings: { settings: unknown; meta: unknown; rev: string } | null = null
  files = new Map<string, StoredFile>()
  /** Simula uma restrição do banco: devolve a mensagem de erro para recusar a linha. */
  reject: ((table: string, row: Row) => string | null) | null = null
  /** Simula queda de conexão. */
  offline = false
  requests = 0

  table(name: string): Map<string, Row> {
    let t = this.tables.get(name)
    if (!t) {
      t = new Map()
      this.tables.set(name, t)
    }
    return t
  }
}

export class MemoryRemote implements RemoteStore {
  readonly db: MemoryDatabase
  readonly userId: string
  constructor(db: MemoryDatabase, userId = 'usuario-teste') {
    this.db = db
    this.userId = userId
  }

  private hit() {
    this.db.requests++
    if (this.db.offline) throw new SyncError('offline', 'Sem conexão com a internet.')
  }

  async selectAll(table: string): Promise<Row[]> {
    this.hit()
    return [...this.db.table(table).values()].filter((r) => r.user_id === this.userId).map(clone)
  }

  async selectIds(table: string): Promise<string[]> {
    return (await this.selectAll(table)).map((r) => String(r.id))
  }

  async upsert(table: string, rows: Row[]): Promise<void> {
    this.hit()
    if (this.db.reject) {
      for (const r of rows) {
        const msg = this.db.reject(table, r)
        if (msg) throw new SyncError('data', msg)
      }
    }
    const t = this.db.table(table)
    for (const r of rows) t.set(String(r.id), clone({ ...r, user_id: this.userId }))
  }

  async remove(table: string, ids: string[]): Promise<void> {
    this.hit()
    const t = this.db.table(table)
    for (const id of ids) if (t.get(id)?.user_id === this.userId) t.delete(id)
  }

  async getRevision(): Promise<string | null> {
    this.hit()
    return this.db.settings?.rev ?? null
  }

  async getSettings(): Promise<RemoteSettings | null> {
    this.hit()
    return this.db.settings ? clone(this.db.settings) : null
  }

  async casRevision(expected: string, rev: string, extra: RevisionExtra): Promise<boolean> {
    this.hit()
    if (!this.db.settings || this.db.settings.rev !== expected) return false
    this.db.settings = { ...this.db.settings, ...clone(extra), rev }
    return true
  }

  async forceRevision(rev: string, extra: RevisionExtra): Promise<void> {
    this.hit()
    this.db.settings = { settings: {}, meta: {}, ...this.db.settings, ...clone(extra), rev }
  }

  async uploadFile(id: string, file: StoredFile): Promise<void> {
    this.hit()
    this.db.files.set(`${this.userId}/${id}`, file)
  }

  async downloadFile(id: string): Promise<StoredFile | null> {
    this.hit()
    return this.db.files.get(`${this.userId}/${id}`) ?? null
  }

  async deleteFiles(ids: string[]): Promise<void> {
    this.hit()
    for (const id of ids) this.db.files.delete(`${this.userId}/${id}`)
  }
}

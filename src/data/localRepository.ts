import type { AppData } from '@/domain/model'
import { idbAvailable, idbClear, idbDelete, idbGet, idbKeys, idbSet, STORES } from '@/lib/idb'
import type { Repository, StoredFile } from './repository'

const DATA_KEY = 'data'
const LS_KEY = 'prumo:data'

/**
 * Armazenamento local no navegador. Usa IndexedDB (sem limite prático de tamanho, guarda anexos);
 * se indisponível (ex.: modo privado restrito), cai para localStorage sem anexos.
 */
export class LocalRepository implements Repository {
  readonly kind = 'local' as const
  readonly label = 'Neste dispositivo'
  private useIdb = idbAvailable()

  async load(): Promise<unknown | null> {
    if (this.useIdb) {
      try {
        const v = await idbGet<unknown>(STORES.kv, DATA_KEY)
        if (v !== undefined) return v
        const legacy = localStorage.getItem(LS_KEY)
        return legacy ? JSON.parse(legacy) : null
      } catch {
        this.useIdb = false
      }
    }
    const raw = localStorage.getItem(LS_KEY)
    return raw ? JSON.parse(raw) : null
  }

  async save(data: AppData): Promise<void> {
    if (this.useIdb) {
      try {
        await idbSet(STORES.kv, DATA_KEY, data)
        return
      } catch (err) {
        this.useIdb = false
        console.warn('IndexedDB falhou, usando localStorage', err)
      }
    }
    localStorage.setItem(LS_KEY, JSON.stringify(data))
  }

  async clear(): Promise<void> {
    localStorage.removeItem(LS_KEY)
    if (this.useIdb) {
      await idbClear(STORES.kv)
      await idbClear(STORES.files)
    }
  }

  /** Valor auxiliar guardado junto com os dados (some junto se o navegador limpar o site). */
  async getKey<T>(key: string): Promise<T | null> {
    if (this.useIdb) {
      try {
        return (await idbGet<T>(STORES.kv, key)) ?? null
      } catch {
        /* cai para localStorage */
      }
    }
    const raw = localStorage.getItem(`prumo:${key}`)
    return raw ? (JSON.parse(raw) as T) : null
  }

  async setKey(key: string, value: unknown): Promise<void> {
    if (this.useIdb) {
      try {
        await idbSet(STORES.kv, key, value)
        return
      } catch {
        /* cai para localStorage */
      }
    }
    localStorage.setItem(`prumo:${key}`, JSON.stringify(value))
  }

  async deleteKey(key: string): Promise<void> {
    localStorage.removeItem(`prumo:${key}`)
    if (this.useIdb) await idbDelete(STORES.kv, key).catch(() => undefined)
  }

  async putFile(id: string, file: StoredFile): Promise<void> {
    if (!this.useIdb) throw new Error('Anexos exigem IndexedDB, indisponível neste navegador.')
    await idbSet(STORES.files, id, file)
  }

  async getFile(id: string): Promise<StoredFile | null> {
    if (!this.useIdb) return null
    return (await idbGet<StoredFile>(STORES.files, id)) ?? null
  }

  async deleteFile(id: string): Promise<void> {
    if (this.useIdb) await idbDelete(STORES.files, id)
  }

  async listFileIds(): Promise<string[]> {
    return this.useIdb ? idbKeys(STORES.files) : []
  }
}

let instance: LocalRepository | null = null

/** Instância única do armazenamento local. */
export function localRepository(): LocalRepository {
  instance ??= new LocalRepository()
  return instance
}

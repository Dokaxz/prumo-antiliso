/** Wrapper mínimo de IndexedDB (sem dependências). */
const DB_NAME = 'prumo'
const DB_VERSION = 1
export const STORES = { kv: 'kv', files: 'files' } as const
type StoreName = (typeof STORES)[keyof typeof STORES]

let dbPromise: Promise<IDBDatabase> | null = null

export function idbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null
  } catch {
    return false
  }
}

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORES.kv)) db.createObjectStore(STORES.kv)
        if (!db.objectStoreNames.contains(STORES.files)) db.createObjectStore(STORES.files)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('Não foi possível abrir o banco local'))
      req.onblocked = () => reject(new Error('Banco local bloqueado por outra aba'))
    })
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode)
        const s = tx.objectStore(store)
        const req = fn(s)
        let result: T
        if (req) req.onsuccess = () => (result = req.result)
        tx.oncomplete = () => resolve(result)
        tx.onerror = () => reject(tx.error ?? new Error('Falha no banco local'))
        tx.onabort = () => reject(tx.error ?? new Error('Operação cancelada no banco local'))
      }),
  )
}

export function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  return run<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
}

export function idbSet(store: StoreName, key: string, value: unknown): Promise<void> {
  return run<IDBValidKey>(store, 'readwrite', (s) => s.put(value, key)).then(() => undefined)
}

export function idbDelete(store: StoreName, key: string): Promise<void> {
  return run<undefined>(store, 'readwrite', (s) => s.delete(key)).then(() => undefined)
}

export function idbKeys(store: StoreName): Promise<string[]> {
  return run<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys()).then((keys) => keys.map(String))
}

export function idbClear(store: StoreName): Promise<void> {
  return run<undefined>(store, 'readwrite', (s) => s.clear()).then(() => undefined)
}

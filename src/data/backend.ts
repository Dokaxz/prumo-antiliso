import type { AppData } from '@/domain/model'
import { localRepository, type LocalRepository } from './localRepository'
import type { ChangeSet, Repository, StoredFile } from './repository'
import { fetchRemoteFile, noteFileDeleted, noteFileSaved, recordLocalChanges } from './sync/engine'

export { localRepository }

/**
 * Repositório usado pelo app: grava sempre neste aparelho (funciona offline) e, com a
 * sincronização ligada, coloca cada alteração na fila de envio para a nuvem.
 */
class SyncingRepository implements Repository {
  readonly kind = 'local' as const
  readonly label = 'Neste dispositivo'
  private readonly local: LocalRepository

  constructor(local: LocalRepository) {
    this.local = local
  }

  load(): Promise<unknown | null> {
    return this.local.load()
  }

  async save(data: AppData, changes: ChangeSet): Promise<void> {
    recordLocalChanges(changes)
    await this.local.save(data)
  }

  clear(): Promise<void> {
    return this.local.clear()
  }

  async putFile(id: string, file: StoredFile): Promise<void> {
    await this.local.putFile(id, file)
    noteFileSaved(id)
  }

  async getFile(id: string): Promise<StoredFile | null> {
    return (await this.local.getFile(id)) ?? (await fetchRemoteFile(id))
  }

  async deleteFile(id: string): Promise<void> {
    await this.local.deleteFile(id)
    noteFileDeleted(id)
  }

  listFileIds(): Promise<string[]> {
    return this.local.listFileIds()
  }
}

let app: SyncingRepository | null = null

export function appRepository(): Repository {
  app ??= new SyncingRepository(localRepository())
  return app
}

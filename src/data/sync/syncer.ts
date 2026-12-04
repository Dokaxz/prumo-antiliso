import type { AppData, ID } from '@/domain/model'
import { nowStamp, uid } from '@/lib/utils'
import type { ChangeSet, StoredFile } from '../repository'
import {
  deserializeOutbox,
  downloadSnapshot,
  emptyOutbox,
  fromSnapshot,
  hasEntityChanges,
  hasMeaningfulData,
  mergeRemote,
  mergeUnion,
  metaSig,
  outboxCount,
  pushEntities,
  pushReplace,
  recordChanges,
  restoreOutbox,
  sameData,
  serializeOutbox,
  settingsSig,
  unionIds,
  type IdSets,
  type Outbox,
  type Rejected,
  type RemoteSnapshot,
  type StoredOutbox,
} from './core'
import { asSyncError, type RemoteStore, type RevisionExtra } from './remote'

/** Como começar quando os dois lados já têm dados. */
export type LinkChoice = 'cloud' | 'merge' | 'device'

/** Estado da sincronização deste aparelho (gravado junto com os dados locais). */
export interface SyncState {
  v: 1
  userId: string
  email: string
  linkedAt: string | null
  /** Última revisão da nuvem já incorporada aqui. */
  lastRev: string | null
  /** Assinatura das preferências/metadados que a nuvem tem (para saber se mudaram aqui). */
  settingsSig: string | null
  metaSig: string | null
  lastSyncAt: string | null
  outbox: StoredOutbox
  rejected: Rejected[]
}

/** O que a sincronização precisa do app (no app real: o store; nos testes: um store falso). */
export interface SyncHost {
  getData(): AppData
  /** Aplica dados vindos da nuvem sem colocá-los na fila de envio. */
  applyFromCloud(data: AppData): Promise<void>
  /** Alterações locais que ainda não chegaram à fila (gravação em andamento). */
  pendingLocal(): { upserts: IdSets; deletes: IdSets }
  /** Espera o app terminar de gravar o que está pendente. */
  settle(): Promise<void>
  getFile(id: ID): Promise<StoredFile | null>
  listFileIds(): Promise<ID[]>
  /** Depois de receber dados: lança assinaturas e contas fixas vencidas (ids estáveis, sem duplicar). */
  afterRemoteApply(): void
}

export interface CycleReport {
  pulled: boolean
  pushed: number
  rejected: Rejected[]
  filesFailed: boolean
  /** A nuvem mudou durante o envio: rodar outro ciclo logo em seguida. */
  retry: boolean
}

const FILE_RETRY_MS = 10 * 60_000

function mergeRejected(old: Rejected[], add: Rejected[]): Rejected[] {
  const map = new Map(old.map((r) => [`${r.table}:${r.id}`, r]))
  for (const r of add) map.set(`${r.table}:${r.id}`, r)
  return [...map.values()].slice(-50)
}

/**
 * Sincronização de um aparelho com a conta na nuvem (local-first):
 *  1. o app grava sempre aqui primeiro; cada alteração entra numa fila;
 *  2. a cada ciclo, se a revisão da nuvem mudou, baixa tudo e mistura (o que ainda
 *     está na fila daqui prevalece);
 *  3. envia a fila e grava uma nova revisão com compare-and-swap — se outro aparelho
 *     enviou no meio, o próximo ciclo baixa as mudanças dele.
 */
export class Syncer {
  readonly remote: RemoteStore
  readonly host: SyncHost
  state: SyncState
  outbox: Outbox
  /** Chamado quando a fila ou o estado mudam (para gravar e atualizar a tela). */
  onChange: () => void = () => {}
  private filesRetryAt = 0

  constructor(remote: RemoteStore, host: SyncHost, state: SyncState) {
    this.remote = remote
    this.host = host
    this.state = state
    this.outbox = deserializeOutbox(state.outbox)
  }

  static newState(userId: string, email: string): SyncState {
    return {
      v: 1,
      userId,
      email,
      linkedAt: null,
      lastRev: null,
      settingsSig: null,
      metaSig: null,
      lastSyncAt: null,
      outbox: serializeOutbox(emptyOutbox()),
      rejected: [],
    }
  }

  /**
   * Primeiro vínculo deste aparelho com a conta: baixa a nuvem e decide sozinho quando um
   * dos lados está vazio. Se os dois têm dados, devolve `auto: null` (o usuário escolhe).
   */
  static async prepare(remote: RemoteStore, host: SyncHost): Promise<{ snap: RemoteSnapshot; auto: LinkChoice | null }> {
    const snap = await downloadSnapshot(remote)
    await host.settle()
    const local = host.getData()
    if (!hasMeaningfulData(snap.collections)) return { snap, auto: 'device' }
    if (!hasMeaningfulData(local) || local.meta.demo) return { snap, auto: 'cloud' }
    return { snap, auto: null }
  }

  private save() {
    this.state.outbox = serializeOutbox(this.outbox)
    this.onChange()
  }

  pendingCount(): number {
    return outboxCount(this.outbox)
  }

  /** Conclui o primeiro vínculo com a escolha feita. */
  async link(choice: LinkChoice, snap: RemoteSnapshot): Promise<void> {
    await this.host.settle()
    const local = this.host.getData()
    const s = this.state
    this.outbox = emptyOutbox()
    if (choice === 'device') {
      this.outbox.replace = true
      s.lastRev = null
      s.settingsSig = null
      s.metaSig = null
    } else {
      if (choice === 'cloud') {
        await this.host.applyFromCloud(fromSnapshot(local, snap))
      } else {
        const { data, push } = mergeUnion(local, snap)
        await this.host.applyFromCloud(data)
        this.outbox.upserts = push
      }
      s.lastRev = snap.rev
      s.settingsSig = settingsSig(snap.settings)
      s.metaSig = metaSig(snap.meta)
    }
    if (choice !== 'cloud') for (const id of await this.host.listFileIds()) this.outbox.files.add(id)
    s.linkedAt = nowStamp()
    this.save()
    if (choice !== 'device') this.host.afterRemoteApply()
  }

  /** Registra alterações locais. Devolve true se vale disparar um ciclo. */
  record(changes: ChangeSet): boolean {
    const touched =
      changes.full ||
      changes.settings ||
      changes.meta ||
      Object.values(changes.upserts).some((s) => s && s.size > 0) ||
      Object.values(changes.deletes).some((s) => s && s.size > 0)
    if (!touched) return false
    recordChanges(this.outbox, changes)
    this.save()
    return true
  }

  queueFile(id: ID): void {
    this.outbox.fileDeletes.delete(id)
    this.outbox.files.add(id)
    this.filesRetryAt = 0
    this.save()
  }

  queueFileDelete(id: ID): void {
    this.outbox.files.delete(id)
    this.outbox.fileDeletes.add(id)
    this.save()
  }

  /** Um ciclo completo: baixar (se mudou), enviar a fila e os anexos. */
  async cycle(opts: { forceFiles?: boolean } = {}): Promise<CycleReport> {
    const report: CycleReport = { pulled: false, pushed: 0, rejected: [], filesFailed: false, retry: false }
    await this.host.settle()
    if (!this.outbox.replace) {
      const rev = await this.remote.getRevision()
      if (rev !== this.state.lastRev) {
        const snap = await downloadSnapshot(this.remote, rev)
        await this.applySnapshot(snap)
        report.pulled = true
      }
    }
    await this.push(report)
    report.filesFailed = await this.syncFiles(Boolean(opts.forceFiles))
    this.state.lastSyncAt = nowStamp()
    this.save()
    return report
  }

  private async applySnapshot(snap: RemoteSnapshot): Promise<void> {
    await this.host.settle()
    const local = this.host.getData()
    const p = this.host.pendingLocal()
    const pending = { upserts: unionIds(this.outbox.upserts, p.upserts), deletes: unionIds(this.outbox.deletes, p.deletes) }
    const dirty = settingsSig(local.settings) !== this.state.settingsSig
    const merged = mergeRemote(local, snap, pending, dirty)
    this.state.lastRev = snap.rev
    if (snap.settings) this.state.settingsSig = settingsSig(snap.settings)
    this.state.metaSig = metaSig(snap.meta)
    if (!sameData(local, merged)) {
      await this.host.applyFromCloud(merged)
      this.host.afterRemoteApply()
    }
    this.save()
  }

  private async push(report: CycleReport): Promise<void> {
    const data = this.host.getData()
    const s = this.state
    const sDirty = settingsSig(data.settings) !== s.settingsSig
    const mDirty = metaSig(data.meta) !== s.metaSig
    if (!hasEntityChanges(this.outbox) && !sDirty && !mDirty) return
    const sent = this.outbox
    this.outbox = emptyOutbox()
    this.outbox.files = sent.files
    this.outbox.fileDeletes = sent.fileDeletes
    const entities: Outbox = { ...sent, files: new Set(), fileDeletes: new Set() }
    this.save()
    try {
      const rejected = sent.replace ? await pushReplace(this.remote, data) : await pushEntities(this.remote, data, sent.upserts, sent.deletes)
      const full = sent.replace || s.lastRev === null
      const extra: RevisionExtra = {}
      if (full || sDirty) extra.settings = data.settings
      if (full || mDirty) extra.meta = data.meta
      const rev = uid()
      let ok = true
      if (full) await this.remote.forceRevision(rev, extra)
      else ok = await this.remote.casRevision(s.lastRev as string, rev, extra)
      if (ok) {
        s.lastRev = rev
        if (extra.settings) s.settingsSig = settingsSig(data.settings)
        if (extra.meta) s.metaSig = metaSig(data.meta)
      } else {
        // Outro aparelho enviou no meio: avisa que houve mudança e baixa tudo no próximo ciclo.
        await this.remote.forceRevision(uid(), {})
        s.lastRev = null
        report.retry = true
      }
      if (rejected.length) s.rejected = mergeRejected(s.rejected, rejected)
      report.rejected = rejected
      report.pushed = outboxCount(entities)
    } catch (err) {
      this.outbox = restoreOutbox(this.outbox, entities)
      throw err
    } finally {
      this.save()
    }
  }

  /** Anexos: melhor esforço — uma falha aqui não trava a sincronização dos dados. */
  private async syncFiles(force: boolean): Promise<boolean> {
    const o = this.outbox
    if (!o.files.size && !o.fileDeletes.size) return false
    if (!force && Date.now() < this.filesRetryAt) return true
    let failed = false
    for (const id of [...o.files]) {
      const f = await this.host.getFile(id)
      if (f) {
        try {
          await this.remote.uploadFile(id, f)
        } catch (err) {
          const e = asSyncError(err)
          if (e.kind === 'offline' || e.kind === 'auth') throw e
          failed = true
          continue
        }
      }
      o.files.delete(id)
    }
    if (o.fileDeletes.size) {
      try {
        await this.remote.deleteFiles([...o.fileDeletes])
        o.fileDeletes.clear()
      } catch (err) {
        const e = asSyncError(err)
        if (e.kind === 'offline' || e.kind === 'auth') throw e
        failed = true
      }
    }
    this.filesRetryAt = failed ? Date.now() + FILE_RETRY_MS : 0
    this.save()
    return failed
  }
}

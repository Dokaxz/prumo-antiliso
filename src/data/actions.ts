import { createEmptyData } from '@/domain/defaults'
import type {
  AppData,
  Attachment,
  CollectionKey,
  EntityOf,
  ID,
  Recurring,
} from '@/domain/model'
import { advance, anchorDayOf, postingFor } from '@/domain/recurring'
import type { ISODate } from '@/lib/dates'
import { uid } from '@/lib/utils'
import { useFinance, type Patch } from './store'

const st = () => useFinance.getState()
const apply = (p: Patch) => st().apply(p)

/** Grava (cria ou atualiza) uma entidade. Retorna o patch inverso. */
export function save<K extends CollectionKey>(col: K, entity: EntityOf<K>): Patch {
  return apply({ upserts: { [col]: [entity] } as Patch['upserts'] })
}

export function saveMany(upserts: NonNullable<Patch['upserts']>): Patch {
  return apply({ upserts })
}

export function remove<K extends CollectionKey>(col: K, ids: ID[]): Patch {
  return apply({ deletes: { [col]: ids } })
}

export function undo(inverse: Patch) {
  apply(inverse)
}

// ---------------------------------------------------------------------------
// Movimentações
// ---------------------------------------------------------------------------

export function markTransactionPaid(id: ID, date: ISODate): Patch | null {
  const tx = st().data.transactions.find((t) => t.id === id)
  if (!tx) return null
  return save('transactions', { ...tx, status: 'paid', date })
}

// ---------------------------------------------------------------------------
// Exclusões com integridade referencial
// ---------------------------------------------------------------------------

export interface CascadeInfo {
  patch: Patch
  summary: string[]
}

export function planDeleteAccount(data: AppData, id: ID): CascadeInfo {
  const tx = data.transactions.filter((t) => t.accountId === id)
  const tr = data.transfers.filter((t) => t.fromAccountId === id || t.toAccountId === id)
  const pay = data.invoicePayments.filter((p) => p.accountId === id)
  const invMoves = data.investmentMovements.filter((m) => m.accountId === id)
  const recs = data.recurrings.filter((r) => r.source.kind === 'account' && r.source.accountId === id)
  const goals = data.goals.filter((g) => g.tracking === 'account' && g.accountId === id)
  const cards = data.cards.filter((c) => c.paymentAccountId === id)
  const summary: string[] = []
  if (tx.length) summary.push(`${tx.length} receitas/despesas`)
  if (tr.length) summary.push(`${tr.length} transferências`)
  if (pay.length) summary.push(`${pay.length} pagamentos de fatura`)
  if (recs.length) summary.push(`${recs.length} recorrências serão desativadas`)
  return {
    summary,
    patch: {
      deletes: {
        accounts: [id],
        transactions: tx.map((t) => t.id),
        transfers: tr.map((t) => t.id),
        invoicePayments: pay.map((p) => p.id),
      },
      upserts: {
        investmentMovements: invMoves.map((m) => ({ ...m, accountId: undefined })),
        recurrings: recs.map((r) => ({ ...r, active: false })),
        goals: goals.map((g) => ({ ...g, tracking: 'manual' as const, accountId: undefined })),
        cards: cards.map((c) => ({ ...c, paymentAccountId: undefined })),
      },
    },
  }
}

export function planDeleteCard(data: AppData, id: ID): CascadeInfo {
  const entries = data.cardEntries.filter((e) => e.cardId === id)
  const pays = data.invoicePayments.filter((p) => p.cardId === id)
  const recs = data.recurrings.filter((r) => r.source.kind === 'card' && r.source.cardId === id)
  const summary: string[] = []
  if (entries.length) summary.push(`${entries.length} compras e lançamentos`)
  if (pays.length) summary.push(`${pays.length} pagamentos de fatura`)
  if (recs.length) summary.push(`${recs.length} assinaturas vinculadas`)
  return {
    summary,
    patch: {
      deletes: {
        cards: [id],
        cardEntries: entries.map((e) => e.id),
        invoicePayments: pays.map((p) => p.id),
        recurrings: recs.map((r) => r.id),
      },
    },
  }
}

export function planDeleteGoal(data: AppData, id: ID): CascadeInfo {
  const c = data.goalContributions.filter((x) => x.goalId === id)
  return {
    summary: c.length ? [`${c.length} aportes registrados`] : [],
    patch: { deletes: { goals: [id], goalContributions: c.map((x) => x.id) } },
  }
}

export function planDeleteInvestment(data: AppData, id: ID): CascadeInfo {
  const mv = data.investmentMovements.filter((m) => m.investmentId === id)
  const vals = data.investmentValuations.filter((v) => v.investmentId === id)
  const summary: string[] = []
  if (mv.length) summary.push(`${mv.length} aportes/resgates`)
  if (vals.length) summary.push(`${vals.length} atualizações de valor`)
  return {
    summary,
    patch: { deletes: { investments: [id], investmentMovements: mv.map((m) => m.id), investmentValuations: vals.map((v) => v.id) } },
  }
}

/** Exclui a categoria movendo tudo que a usa para outra categoria do mesmo tipo. */
export function planDeleteCategory(data: AppData, id: ID, replacementId: ID): CascadeInfo {
  const tx = data.transactions.filter((t) => t.categoryId === id)
  const ce = data.cardEntries.filter((e) => e.categoryId === id)
  const rc = data.recurrings.filter((r) => r.categoryId === id)
  const bu = data.budgets.filter((b) => b.categoryId === id)
  const moved = tx.length + ce.length + rc.length
  return {
    summary: [moved ? `${moved} lançamentos serão movidos` : '', bu.length ? `${bu.length} orçamento excluído` : ''].filter(Boolean),
    patch: {
      deletes: { categories: [id], budgets: bu.map((b) => b.id) },
      upserts: {
        transactions: tx.map((t) => ({ ...t, categoryId: replacementId })),
        cardEntries: ce.map((e) => ({ ...e, categoryId: replacementId })),
        recurrings: rc.map((r) => ({ ...r, categoryId: replacementId })),
      },
    },
  }
}

// ---------------------------------------------------------------------------
// Recorrências
// ---------------------------------------------------------------------------

/** Lança agora a próxima ocorrência (para recorrências sem lançamento automático) e avança a data. */
export function postRecurringNow(id: ID): Patch | null {
  const data = st().data
  const rec = data.recurrings.find((r) => r.id === id)
  if (!rec) return null
  const posting = postingFor(data, rec, rec.nextDate)
  if (!posting) return null
  const next: Recurring = { ...rec, nextDate: advance(rec.nextDate, rec.frequency, anchorDayOf(rec)) }
  if (next.endDate && next.nextDate > next.endDate) next.active = false
  return apply({
    upserts: {
      recurrings: [next],
      ...(posting.transaction ? { transactions: [posting.transaction] } : {}),
      ...(posting.cardEntry ? { cardEntries: [posting.cardEntry] } : {}),
    },
  })
}

export function skipRecurring(id: ID): Patch | null {
  const rec = st().data.recurrings.find((r) => r.id === id)
  if (!rec) return null
  return save('recurrings', { ...rec, nextDate: advance(rec.nextDate, rec.frequency, anchorDayOf(rec)) })
}

// ---------------------------------------------------------------------------
// Alertas
// ---------------------------------------------------------------------------

export function dismissAlert(id: string, today: ISODate) {
  st().updateMeta((m) => ({ dismissedAlerts: { ...m.dismissedAlerts, [id]: today } }))
}

export function restoreAlerts() {
  st().updateMeta({ dismissedAlerts: {} })
}

// ---------------------------------------------------------------------------
// Anexos
// ---------------------------------------------------------------------------

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
const ALLOWED = /^(image\/(png|jpe?g|webp|gif|heic|heif)|application\/pdf)$/i

export async function storeAttachment(file: File): Promise<Attachment> {
  const repo = st().repo
  if (!repo) throw new Error('Armazenamento indisponível')
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error(`${file.name}: máximo de 5 MB por arquivo`)
  if (!ALLOWED.test(file.type)) throw new Error(`${file.name}: envie imagem (PNG, JPG, WEBP) ou PDF`)
  const id = uid()
  await repo.putFile(id, { blob: file, name: file.name, type: file.type })
  return { id, name: file.name, type: file.type, size: file.size }
}

export async function openAttachment(att: Attachment): Promise<void> {
  const repo = st().repo
  const f = await repo?.getFile(att.id)
  if (!f) throw new Error('Arquivo não encontrado neste dispositivo')
  // O tipo pode vir de um backup ou da nuvem: só abre direto imagem/PDF. Qualquer outro tipo
  // (ex.: text/html) rodaria na mesma origem do app, então vira download.
  const blob = ALLOWED.test(f.blob.type) ? f.blob : new Blob([f.blob], { type: 'application/octet-stream' })
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Remove arquivos que não são mais referenciados por nenhuma movimentação. */
export async function collectOrphanFiles(): Promise<number> {
  const { repo, data } = st()
  if (!repo) return 0
  const used = new Set(data.transactions.flatMap((t) => t.attachments.map((a) => a.id)))
  const ids = await repo.listFileIds()
  let n = 0
  for (const id of ids) {
    if (!used.has(id)) {
      await repo.deleteFile(id)
      n++
    }
  }
  return n
}

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------

export async function resetAllData(): Promise<void> {
  const { repo } = st()
  if (repo) {
    const ids = await repo.listFileIds()
    for (const id of ids) await repo.deleteFile(id)
  }
  const fresh = createEmptyData()
  await st().replaceAll(fresh)
}

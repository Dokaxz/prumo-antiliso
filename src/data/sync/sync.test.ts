import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEmptyData } from '@/domain/defaults'
import { buildDemoData } from '@/domain/demo'
import { COLLECTIONS, parseAppData, type AppData, type CollectionKey, type EntityOf, type ID } from '@/domain/model'
import { materializeRecurrings } from '@/domain/recurring'
import { stableId } from '@/lib/utils'
import { emptyChangeSet, type ChangeSet, type StoredFile } from '../repository'
import { settingsSig, stable, type IdSets } from './core'
import { fieldsOf, fromRow, TABLES, toRow, toSnake } from './mapping'
import { MemoryDatabase, MemoryRemote, SyncError } from './remote'
import { Syncer, type LinkChoice, type SyncHost } from './syncer'

const TODAY = '2026-11-19'
type Entity = { id: ID }

/** Aparelho de mentira: guarda o documento em memória e avisa a sincronização como o store real. */
class Device implements SyncHost {
  data: AppData
  files = new Map<string, StoredFile>()
  syncer: Syncer
  constructor(db: MemoryDatabase, data: AppData, userId = 'u1') {
    this.data = parseAppData(data)
    this.syncer = new Syncer(new MemoryRemote(db, userId), this, Syncer.newState(userId, 'eu@exemplo.com'))
  }
  getData() {
    return this.data
  }
  async applyFromCloud(d: AppData) {
    this.data = parseAppData(d)
  }
  pendingLocal() {
    return { upserts: {}, deletes: {} }
  }
  async settle() {}
  async getFile(id: ID) {
    return this.files.get(id) ?? null
  }
  async listFileIds() {
    return [...this.files.keys()]
  }
  afterRemoteApply() {
    this.automations()
  }

  /** Igual ao store: grava/exclui entidades e registra o ChangeSet. */
  apply(upserts: Partial<{ [K in CollectionKey]: EntityOf<K>[] }>, deletes: Partial<Record<CollectionKey, ID[]>> = {}) {
    const cs: ChangeSet = emptyChangeSet()
    const next = { ...this.data } as Record<CollectionKey, Entity[]> & AppData
    for (const col of COLLECTIONS) {
      const ups = (upserts[col] ?? []) as Entity[]
      const dels = deletes[col] ?? []
      if (!ups.length && !dels.length) continue
      let list = [...(next[col] as Entity[])]
      for (const e of ups) {
        const i = list.findIndex((x) => x.id === e.id)
        if (i >= 0) list[i] = e
        else list.push(e)
        ;(cs.upserts[col] ??= new Set()).add(e.id)
        cs.deletes[col]?.delete(e.id)
      }
      if (dels.length) {
        list = list.filter((e) => !dels.includes(e.id))
        for (const id of dels) {
          ;(cs.deletes[col] ??= new Set()).add(id)
          cs.upserts[col]?.delete(id)
        }
      }
      ;(next as Record<CollectionKey, Entity[]>)[col] = list
    }
    cs.meta = true
    this.data = next
    this.syncer.record(cs)
  }

  replace(data: AppData) {
    this.data = parseAppData(data)
    this.syncer.record({ ...emptyChangeSet(), full: true })
  }

  settings(p: Partial<AppData['settings']>) {
    this.data = { ...this.data, settings: { ...this.data.settings, ...p } }
    this.syncer.record({ ...emptyChangeSet(), settings: true })
  }

  automations() {
    const rec = materializeRecurrings(this.data, TODAY)
    this.apply({ transactions: rec.transactions, cardEntries: rec.cardEntries, recurrings: rec.recurrings })
  }

  async link(choice?: LinkChoice) {
    const { snap, auto } = await Syncer.prepare(this.syncer.remote, this)
    const pick = choice ?? auto
    if (!pick) throw new Error('precisa escolher')
    await this.syncer.link(pick, snap)
    return { auto, pick }
  }

  sync() {
    return this.syncer.cycle()
  }
}

function sameContent(a: AppData, b: AppData) {
  for (const col of COLLECTIONS) {
    const sa = (a[col] as Entity[]).map((e) => stable(e)).sort()
    const sb = (b[col] as Entity[]).map((e) => stable(e)).sort()
    expect(sa, col).toEqual(sb)
  }
  expect(settingsSig(a.settings)).toBe(settingsSig(b.settings))
}

function demo(): AppData {
  return parseAppData(buildDemoData(TODAY))
}

function realData(): AppData {
  const d = demo()
  d.meta.demo = false
  return d
}

describe('mapeamento para o Supabase', () => {
  it('ida e volta de todas as entidades da demonstração sem perder nada', () => {
    const d = demo()
    for (const col of COLLECTIONS) {
      for (const e of d[col] as Entity[]) {
        const row = JSON.parse(JSON.stringify(toRow(col, e as EntityOf<typeof col>, 'u1')))
        const back = fromRow(col, row)
        expect(back.ok, `${col} ${e.id}`).toBe(true)
        if (back.ok) expect(stable(back.entity)).toBe(stable({ ...e, createdAt: new Date((e as unknown as { createdAt: string }).createdAt).toISOString() }))
      }
    }
  })

  it('as colunas do schema.sql batem com os campos do modelo', () => {
    const sql = readFileSync(resolve(process.cwd(), 'supabase/schema.sql'), 'utf8')
    for (const col of COLLECTIONS) {
      const table = TABLES[col]
      const m = sql.match(new RegExp(`create table if not exists ${table} \\(([\\s\\S]*?)\\n\\);`))
      expect(m, table).toBeTruthy()
      const cols = m![1]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('--') && !l.startsWith('check'))
        .map((l) => l.split(/\s+/)[0].replace(/"/g, ''))
      const expected = [...fieldsOf(col).map(toSnake), 'user_id', 'seq'].sort()
      expect(cols.sort(), table).toEqual(expected)
    }
  })

  it('null só vira valor onde o modelo aceita null (orçamento total)', () => {
    const b = fromRow('budgets', { id: 'b1', category_id: null, amount: 1000, alert_percent: 80, created_at: '2026-01-01T00:00:00+00:00' })
    expect(b.ok && b.entity.categoryId).toBe(null)
    const t = fromRow('transactions', {
      id: 't1', type: 'expense', description: 'X', amount: 100, date: '2026-01-02', category_id: 'c', account_id: 'a',
      payment_method: 'pix', status: 'paid', notes: null, tags: [], attachments: [], recurring_id: null, import_id: null, created_at: '2026-01-01T00:00:00+00:00',
    })
    expect(t.ok && 'notes' in t.entity).toBe(false)
  })
})

describe('ids estáveis', () => {
  it('o mesmo texto gera o mesmo UUID em qualquer aparelho', () => {
    const a = stableId('rec:abc:2026-11-05')
    expect(a).toBe(stableId('rec:abc:2026-11-05'))
    expect(a).not.toBe(stableId('rec:abc:2026-12-05'))
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

describe('sincronização entre dois aparelhos', () => {
  it('primeiro aparelho envia, o segundo (vazio) recebe tudo', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    expect((await pc.link()).pick).toBe('device')
    await pc.sync()
    expect(db.table('transactions').size).toBe(pc.data.transactions.length)

    const phone = new Device(db, createEmptyData())
    expect((await phone.link()).pick).toBe('cloud')
    sameContent(phone.data, pc.data)
  })

  it('alterações dos dois lados chegam ao outro', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()

    const t = { ...phone.data.transactions[0], id: 'novo-celular', description: 'Café no celular', amount: 750 }
    phone.apply({ transactions: [t] })
    const card = { ...pc.data.cards[0], name: 'Cartão renomeado no PC' }
    pc.apply({ cards: [card] })

    await phone.sync()
    await pc.sync()
    await phone.sync()

    expect(pc.data.transactions.find((x) => x.id === 'novo-celular')?.description).toBe('Café no celular')
    expect(phone.data.cards.find((c) => c.id === card.id)?.name).toBe('Cartão renomeado no PC')
    sameContent(pc.data, phone.data)
  })

  it('exclusão em um aparelho some do outro', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    const gone = pc.data.transactions[0].id
    pc.apply({}, { transactions: [gone] })
    await pc.sync()
    await phone.sync()
    expect(phone.data.transactions.some((t) => t.id === gone)).toBe(false)
    expect(db.table('transactions').has(gone)).toBe(false)
  })

  it('o que ainda não foi enviado aqui não é atropelado pelo que chega da nuvem', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()

    const acc = phone.data.accounts[0]
    phone.apply({ accounts: [{ ...acc, name: 'Nome do celular' }] }) // ainda não enviado
    pc.apply({ accounts: [{ ...acc, institution: 'Mudou no PC' }], goals: [{ ...pc.data.goals[0], name: 'Meta do PC' }] })
    await pc.sync()

    await phone.sync() // baixa (preservando a conta pendente) e depois envia
    expect(phone.data.accounts[0].name).toBe('Nome do celular')
    expect(phone.data.goals[0].name).toBe('Meta do PC')
    await pc.sync()
    expect(pc.data.accounts.find((a) => a.id === acc.id)?.name).toBe('Nome do celular')
  })

  it('sem internet a fila fica guardada e é enviada depois', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const t = { ...pc.data.transactions[0], id: 'offline-1', description: 'Feito sem internet' }
    pc.apply({ transactions: [t] })
    db.offline = true
    await expect(pc.sync()).rejects.toBeInstanceOf(SyncError)
    expect(pc.syncer.pendingCount()).toBeGreaterThan(0)
    db.offline = false
    await pc.sync()
    expect(pc.syncer.pendingCount()).toBe(0)
    expect(db.table('transactions').has('offline-1')).toBe(true)
  })

  it('uma linha recusada pelo banco não trava as outras', async () => {
    const db = new MemoryDatabase()
    db.reject = (table, row) => (table === 'transactions' && row.description === 'Ruim' ? 'violates check constraint' : null)
    const d = realData()
    d.transactions[3] = { ...d.transactions[3], description: 'Ruim' }
    const pc = new Device(db, d)
    await pc.link()
    const report = await pc.sync()
    expect(report.rejected.map((r) => r.id)).toEqual([d.transactions[3].id])
    expect(db.table('transactions').size).toBe(d.transactions.length - 1)
  })

  it('juntar os dois: une tudo e funde categorias de mesmo nome', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()

    const mine = createEmptyData() // categorias padrão com outros ids
    const food = mine.categories.find((c) => c.kind === 'expense')!
    mine.accounts.push({ id: 'acc-celular', name: 'Conta do celular', institution: '', type: 'checking', initialBalance: 0, color: '#000000', includeInTotal: true, archived: false, createdAt: `${TODAY}T12:00:00.000Z` })
    mine.transactions.push({
      id: 'tx-celular', type: 'expense', description: 'Almoço', amount: 3200, date: TODAY, categoryId: food.id, accountId: 'acc-celular',
      paymentMethod: 'pix', status: 'paid', tags: [], attachments: [], createdAt: `${TODAY}T12:00:00.000Z`,
    })
    const phone = new Device(db, mine)
    const prep = await Syncer.prepare(phone.syncer.remote, phone)
    expect(prep.auto).toBe(null)
    await phone.syncer.link('merge', prep.snap)
    await phone.sync()
    await pc.sync()

    const cloudFood = pc.data.categories.find((c) => c.kind === food.kind && c.name === food.name)!
    expect(pc.data.transactions.find((t) => t.id === 'tx-celular')?.categoryId).toBe(cloudFood.id)
    expect(pc.data.categories.filter((c) => c.kind === food.kind && c.name === food.name)).toHaveLength(1)
    expect(pc.data.accounts.some((a) => a.id === 'acc-celular')).toBe(true)
    sameContent(pc.data, phone.data)
  })

  it('restaurar backup / apagar tudo num aparelho substitui a nuvem e os outros', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    pc.replace(createEmptyData())
    await pc.sync()
    await phone.sync()
    expect(phone.data.transactions).toHaveLength(0)
    expect(db.table('transactions').size).toBe(0)
    sameContent(pc.data, phone.data)
  })

  it('envios ao mesmo tempo: quem perde a corrida baixa as mudanças do outro', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    await phone.sync()

    // o celular envia bem no meio do envio do PC
    const remote = pc.syncer.remote as MemoryRemote
    const realCas = remote.casRevision.bind(remote)
    let raced = false
    remote.casRevision = async (expected, rev, extra) => {
      if (!raced) {
        raced = true
        await phone.sync()
      }
      return realCas(expected, rev, extra)
    }
    pc.apply({ goals: [{ ...pc.data.goals[0], name: 'Meta do PC' }] })
    phone.apply({ investments: [{ ...phone.data.investments[0], name: 'Investimento do celular' }] })
    const report = await pc.sync()
    expect(report.retry).toBe(true)
    await pc.sync()
    await phone.sync()
    expect(pc.data.investments[0].name).toBe('Investimento do celular')
    expect(phone.data.goals[0].name).toBe('Meta do PC')
    sameContent(pc.data, phone.data)
  })

  it('assinaturas lançadas nos dois aparelhos não duplicam', async () => {
    const db = new MemoryDatabase()
    const base = realData()
    for (const r of base.recurrings) r.nextDate = '2026-09-01'
    const pc = new Device(db, base)
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    // os dois lançam as cobranças vencidas antes de conversar
    pc.automations()
    phone.automations()
    await pc.sync()
    await phone.sync()
    await pc.sync()
    const ids = pc.data.transactions.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    sameContent(pc.data, phone.data)
  })

  it('preferências viajam, mas tema e ocultar valores ficam em cada aparelho', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    pc.settings({ profileName: 'Drew', theme: 'light', hideValues: true })
    await pc.sync()
    await phone.sync()
    expect(phone.data.settings.profileName).toBe('Drew')
    expect(phone.data.settings.theme).toBe('dark')
    expect(phone.data.settings.hideValues).toBe(false)
  })

  it('anexos sobem para a nuvem e o outro aparelho consegue baixar', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    const file: StoredFile = { blob: new Blob(['recibo']), name: 'recibo.pdf', type: 'application/pdf' }
    pc.files.set('arq-1', file)
    pc.syncer.queueFile('arq-1')
    await pc.sync()
    const phone = new Device(db, createEmptyData())
    await phone.link()
    expect(await phone.syncer.remote.downloadFile('arq-1')).toBeTruthy()
  })

  it('a fila sobrevive a fechar e abrir o app (serialização)', async () => {
    const db = new MemoryDatabase()
    const pc = new Device(db, realData())
    await pc.link()
    await pc.sync()
    pc.apply({}, { transactions: [pc.data.transactions[0].id] })
    const saved = JSON.parse(JSON.stringify(pc.syncer.state))
    const reopened = new Syncer(pc.syncer.remote, pc, saved)
    expect(reopened.pendingCount()).toBe(1)
    const dels: IdSets = reopened.outbox.deletes
    expect(dels.transactions?.size).toBe(1)
  })
})

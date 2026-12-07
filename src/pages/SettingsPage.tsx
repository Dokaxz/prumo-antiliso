import { ArrowDown, ArrowUp, Database, Download, FileSpreadsheet, HardDrive, Pencil, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IconTile } from '@/components/icons'
import { enableBrowserNotifications } from '@/components/layout/AlertsSheet'
import { PhoneAccessContent } from '@/components/layout/PhoneAccess'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm } from '@/components/ui/Confirm'
import { Dialog } from '@/components/ui/Dialog'
import { Badge, PageHeader, Panel } from '@/components/ui/Display'
import { Field, FormGrid, Input, Select, Switch } from '@/components/ui/Field'
import { ColorPicker } from '@/components/ui/Pickers'
import { Segmented, Tabs } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/Toast'
import { collectOrphanFiles, planDeleteCategory, resetAllData } from '@/data/actions'
import { isLinked, useSync } from '@/data/sync/engine'
import { SyncPanel } from '@/features/SyncPanel'
import { getData, useFinance } from '@/data/store'
import { useUI } from '@/data/ui'
import { buildDemoData } from '@/domain/demo'
import { WIDGET_LABEL } from '@/domain/labels'
import { buildMovements } from '@/domain/ledger'
import { DEFAULT_WIDGETS, parseAppData, type Category, type CategoryKind, type NotificationPrefs, type Settings } from '@/domain/model'
import { useData, useToday } from '@/hooks/useFinance'
import { downloadBlob, exportXLSX, slugDate, type ExportTable } from '@/lib/export'
import { CURRENCIES, type CurrencyCode } from '@/lib/money'
import { savedToast } from '@/features/shared'

type Section = 'appearance' | 'dashboard' | 'categories' | 'notifications' | 'preferences' | 'data' | 'sync' | 'phone'

/** Aviso extra nas ações que trocam todos os dados quando a sincronização está ligada. */
const cloudNote = () => (isLinked() ? ' Com a sincronização ligada, a nuvem e os seus outros aparelhos também recebem essa troca.' : '')

const PRIMARY_SWATCHES = ['#2F6BFF', '#3b82f6', '#0ea5e9', '#14b8a6', '#16a34a', '#7C6CF0', '#8b5cf6', '#db2777', '#ea580c', '#64748b']

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

async function exportBackup(includeFiles: boolean) {
  const { data, repo } = useFinance.getState()
  const files: Array<{ id: string; name: string; type: string; base64: string }> = []
  if (includeFiles && repo) {
    for (const id of await repo.listFileIds()) {
      const f = await repo.getFile(id)
      if (f) files.push({ id, name: f.name, type: f.type, base64: await blobToBase64(f.blob) })
    }
  }
  const payload = { app: 'antiliso', format: 1, exportedAt: new Date().toISOString(), data, files }
  downloadBlob(`antiliso-backup-${slugDate()}.json`, new Blob([JSON.stringify(payload)], { type: 'application/json' }))
  toast.success('Backup baixado', { description: includeFiles ? `${files.length} anexo(s) incluído(s).` : 'Guarde o arquivo em um lugar seguro.' })
}

async function importBackup(file: File) {
  if (file.size > 200 * 1024 * 1024) throw new Error('Arquivo grande demais (máx. 200 MB).')
  const json = JSON.parse(await file.text()) as { app?: string; data?: unknown; files?: Array<{ id: string; name: string; type: string; base64: string }> }
  const doc = json?.app === 'antiliso' || json?.app === 'prumo' ? json.data : json
  const parsed = parseAppData(doc)
  const counts = `${parsed.accounts.length} contas, ${parsed.cards.length} cartões, ${parsed.transactions.length + parsed.cardEntries.length} lançamentos`
  const ok = await confirm({
    title: 'Restaurar este backup?',
    message: `Os dados atuais serão substituídos pelos do arquivo (${counts}). Faça um backup antes, se precisar.${cloudNote()}`,
    confirmLabel: 'Restaurar',
    tone: 'danger',
  })
  if (!ok) return
  await useFinance.getState().replaceAll(parsed)
  const repo = useFinance.getState().repo
  let restored = 0
  if (repo && Array.isArray(json.files)) {
    for (const f of json.files) {
      if (!f?.id || !f.base64) continue
      await repo.putFile(f.id, { blob: base64ToBlob(f.base64, f.type), name: f.name, type: f.type })
      restored++
    }
  }
  toast.success('Backup restaurado', { description: restored ? `${restored} anexo(s) recuperado(s).` : undefined })
}

function DeleteCategoryDialog({ category, onClose }: { category: Category; onClose: () => void }) {
  const data = useData()
  const options = data.categories.filter((c) => c.kind === category.kind && c.id !== category.id && !c.archived)
  const [target, setTarget] = useState(options[0]?.id ?? '')
  const plan = target ? planDeleteCategory(data, category.id, target) : null
  return (
    <Dialog
      open
      onClose={onClose}
      variant="modal"
      size="sm"
      title={`Excluir “${category.name}”?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            disabled={!plan}
            onClick={() => {
              if (!plan) return
              savedToast('Categoria excluída', useFinance.getState().apply(plan.patch))
              onClose()
            }}
          >
            Excluir
          </Button>
        </>
      }
    >
      {options.length === 0 ? (
        <p className="text-sm text-fg-2">Crie outra categoria deste tipo antes: os lançamentos precisam ser movidos para algum lugar.</p>
      ) : (
        <div className="space-y-3">
          <Field label="Mover os lançamentos para">
            <Select value={target} onChange={(e) => setTarget(e.target.value)} options={options.map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
          {plan && plan.summary.length > 0 && <p className="text-[13px] text-fg-3">{plan.summary.join(' · ')}</p>}
        </div>
      )}
    </Dialog>
  )
}

function DataLocation({ onSync }: { onSync: () => void }) {
  const phase = useSync((st) => st.phase)
  const email = useSync((st) => st.email)
  if (phase === 'linked')
    return (
      <p className="text-[13px] leading-relaxed text-fg-2">
        Seus dados ficam salvos neste aparelho e sincronizados com a sua conta na nuvem{email ? ` (${email})` : ''}: o que você muda aqui aparece nos outros aparelhos conectados.
      </p>
    )
  return (
    <>
      <p className="text-[13px] leading-relaxed text-fg-2">
        Seus dados ficam salvos neste navegador, neste aparelho (IndexedDB). Eles continuam aqui ao fechar e abrir o app, mas não aparecem em outro navegador ou aparelho.
      </p>
      <button type="button" onClick={onSync} className="w-full rounded-ctl bg-surface-2 px-3 py-2.5 text-left text-[12.5px] text-fg-2 transition-colors hover:bg-surface-3">
        <strong className="text-fg">Quer os mesmos dados no PC e no celular?</strong> Ligue a sincronização (grátis, com uma conta no Supabase) ›
      </button>
    </>
  )
}

export default function SettingsPage() {
  const data = useData()
  const today = useToday()
  const s = data.settings
  const update = useFinance((st) => st.updateSettings)
  const openSheet = useUI((st) => st.openSheet)
  const [params] = useSearchParams()
  const [section, setSection] = useState<Section>(() => {
    const s = params.get('secao')
    if (s === 'sincronizar' || params.has('conectar')) return 'sync'
    return s === 'dashboard' || s === 'categories' || s === 'notifications' || s === 'preferences' || s === 'data' || s === 'phone' ? s : 'appearance'
  })
  const [catKind, setCatKind] = useState<CategoryKind>('expense')
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [includeFiles, setIncludeFiles] = useState(true)
  const fileInput = useRef<HTMLInputElement>(null)
  const set = (p: Partial<Settings>) => update(p)
  const setN = (p: Partial<NotificationPrefs>) => update({ notifications: { ...s.notifications, ...p } })

  const moveWidget = (i: number, dir: -1 | 1) => {
    const list = [...s.dashboard]
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    set({ dashboard: list })
  }

  return (
    <div>
      <PageHeader title="Configurações" description="Aparência, categorias, alertas, preferências e seus dados." />
      <Tabs
        className="mb-5"
        value={section}
        onChange={setSection}
        tabs={[
          { value: 'appearance', label: 'Perfil e aparência' },
          { value: 'dashboard', label: 'Dashboard' },
          { value: 'categories', label: 'Categorias' },
          { value: 'notifications', label: 'Notificações' },
          { value: 'preferences', label: 'Preferências' },
          { value: 'data', label: 'Dados e backup' },
          { value: 'sync', label: 'Sincronização' },
          { value: 'phone', label: 'Celular' },
        ]}
      />

      {section === 'sync' && <SyncPanel />}

      {section === 'phone' && (
        <Panel className="max-w-2xl p-5">
          <PhoneAccessContent active />
        </Panel>
      )}

      {section === 'appearance' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel className="space-y-5 p-5">
            <Field label="Seu nome" hint="Usado na saudação do início.">
              <Input value={s.profileName} onChange={(e) => set({ profileName: e.target.value.slice(0, 40) })} placeholder="Como quer ser chamado?" />
            </Field>
            <Field label="Tema">
              <Segmented
                block
                value={s.theme}
                onChange={(t) => set({ theme: t })}
                options={[
                  { value: 'dark', label: 'Escuro' },
                  { value: 'light', label: 'Claro' },
                  { value: 'system', label: 'Do sistema' },
                ]}
              />
            </Field>
            <Field label="Formato dos cartões e painéis">
              <Segmented
                block
                value={s.radius}
                onChange={(r) => set({ radius: r })}
                options={[
                  { value: 'sharp', label: 'Retos' },
                  { value: 'soft', label: 'Suaves' },
                  { value: 'round', label: 'Arredondados' },
                ]}
              />
            </Field>
            <Switch checked={s.hideValues} onChange={(v) => set({ hideValues: v })} label="Ocultar valores" description="Esconde os valores em todas as telas (útil em público). Também no ícone de olho no topo." />
            <Switch checked={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })} label="Reduzir animações" />
          </Panel>
          <Panel className="space-y-5 p-5">
            <Field label="Cores do app" hint={s.monochrome ? 'Dourado só nos botões e no que está selecionado. Outras cores aparecem só em alertas importantes (vencido, atrasado).' : 'Escolha a cor principal e a de destaque abaixo.'}>
              <Segmented
                block
                value={s.monochrome ? 'mono' : 'color'}
                onChange={(v) => set({ monochrome: v === 'mono' })}
                options={[
                  { value: 'mono', label: 'Preto, branco e dourado' },
                  { value: 'color', label: 'Coloridas' },
                ]}
              />
            </Field>
            {!s.monochrome && (
              <>
                <Field label="Cor principal" hint="Botões, navegação, destaques e o painel de saldo.">
                  <ColorPicker value={s.primaryColor} onChange={(c) => set({ primaryColor: c })} swatches={PRIMARY_SWATCHES} />
                </Field>
                <Field label="Cor de destaque" hint="Detalhes secundários e metas.">
                  <ColorPicker value={s.accentColor} onChange={(c) => set({ accentColor: c })} swatches={PRIMARY_SWATCHES} />
                </Field>
              </>
            )}
            <Button variant="ghost" size="sm" icon={<RotateCcw className="size-4" />} onClick={() => set({ monochrome: true, primaryColor: '#2F6BFF', accentColor: '#7C6CF0', radius: 'soft', theme: 'dark' })}>
              Restaurar aparência padrão
            </Button>
            <p className="text-[12.5px] text-fg-3">A aparência de cada cartão de crédito é personalizada no próprio cartão (Editar cartão › Aparência).</p>
          </Panel>
        </div>
      )}

      {section === 'dashboard' && (
        <Panel className="max-w-2xl p-5">
          <p className="mb-4 text-[13px] text-fg-3">Escolha o que aparece na tela inicial e em que ordem.</p>
          <ul className="space-y-2">
            {s.dashboard.map((w, i) => (
              <li key={w.id} className="flex items-center gap-3 rounded-ctl border border-line px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-fg">{WIDGET_LABEL[w.id].title}</p>
                  <p className="text-[12px] text-fg-3">{WIDGET_LABEL[w.id].hint}</p>
                </div>
                <IconButton label="Mover para cima" size="sm" disabled={i === 0} onClick={() => moveWidget(i, -1)}>
                  <ArrowUp className="size-4" />
                </IconButton>
                <IconButton label="Mover para baixo" size="sm" disabled={i === s.dashboard.length - 1} onClick={() => moveWidget(i, 1)}>
                  <ArrowDown className="size-4" />
                </IconButton>
                <Switch checked={w.visible} onChange={(v) => set({ dashboard: s.dashboard.map((x) => (x.id === w.id ? { ...x, visible: v } : x)) })} />
              </li>
            ))}
          </ul>
          <Button className="mt-4" variant="ghost" size="sm" icon={<RotateCcw className="size-4" />} onClick={() => set({ dashboard: DEFAULT_WIDGETS.map((w) => ({ ...w })) })}>
            Restaurar padrão
          </Button>
        </Panel>
      )}

      {section === 'categories' && (
        <Panel className="max-w-3xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Segmented
              value={catKind}
              onChange={setCatKind}
              options={[
                { value: 'expense', label: 'Despesas' },
                { value: 'income', label: 'Receitas' },
              ]}
            />
            <Button size="sm" variant="primary" icon={<Plus className="size-4" />} onClick={() => openSheet({ type: 'category', kind: catKind })}>
              Nova categoria
            </Button>
          </div>
          <ul className="divide-y divide-line">
            {data.categories
              .filter((c) => c.kind === catKind)
              .map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  <IconTile name={c.icon} color={c.color} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-[14px] text-fg">{c.name}</span>
                  {c.archived && <Badge>Arquivada</Badge>}
                  <IconButton label={`Editar ${c.name}`} size="sm" onClick={() => openSheet({ type: 'category', id: c.id })}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label={`Excluir ${c.name}`} size="sm" onClick={() => setDeleting(c)}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </li>
              ))}
          </ul>
          {deleting && <DeleteCategoryDialog category={deleting} onClose={() => setDeleting(null)} />}
        </Panel>
      )}

      {section === 'notifications' && (
        <Panel className="max-w-2xl space-y-5 p-5">
          <Switch
            checked={s.notifications.browser}
            onChange={(v) => (v ? void enableBrowserNotifications() : setN({ browser: false }))}
            label="Notificações do navegador"
            description="Mostra os avisos também como notificação do sistema enquanto o app estiver aberto."
          />
          <div className="h-px bg-line" />
          <Switch checked={s.notifications.invoices} onChange={(v) => setN({ invoices: v })} label="Faturas perto do vencimento" />
          {s.notifications.invoices && (
            <Field label="Avisar com antecedência de">
              <Select value={String(s.notifications.invoiceDays)} onChange={(e) => setN({ invoiceDays: Number(e.target.value) })} options={[1, 2, 3, 5, 7, 10].map((n) => ({ value: String(n), label: `${n} dia(s)` }))} />
            </Field>
          )}
          <Switch checked={s.notifications.bills} onChange={(v) => setN({ bills: v })} label="Contas a pagar" description="Despesas marcadas como “a pagar”." />
          {s.notifications.bills && (
            <Field label="Avisar com antecedência de">
              <Select value={String(s.notifications.billDays)} onChange={(e) => setN({ billDays: Number(e.target.value) })} options={[0, 1, 2, 3, 5, 7].map((n) => ({ value: String(n), label: n === 0 ? 'No dia' : `${n} dia(s)` }))} />
            </Field>
          )}
          <Switch checked={s.notifications.cardLimit} onChange={(v) => setN({ cardLimit: v })} label="Limite do cartão acabando" />
          {s.notifications.cardLimit && (
            <Field label={`Avisar ao usar ${s.notifications.cardLimitPercent}% do limite`}>
              <input type="range" min={50} max={100} step={5} value={s.notifications.cardLimitPercent} onChange={(e) => setN({ cardLimitPercent: Number(e.target.value) })} className="w-full accent-[var(--primary)]" />
            </Field>
          )}
          <Switch checked={s.notifications.budgets} onChange={(v) => setN({ budgets: v })} label="Orçamento perto do limite ou ultrapassado" />
          <Switch checked={s.notifications.subscriptions} onChange={(v) => setN({ subscriptions: v })} label="Assinaturas próximas da cobrança" />
          <Switch checked={s.notifications.goals} onChange={(v) => setN({ goals: v })} label="Metas atingidas" />
        </Panel>
      )}

      {section === 'preferences' && (
        <Panel className="max-w-2xl p-5">
          <FormGrid>
            <Field label="Moeda" hint="Altera só a exibição; os valores não são convertidos.">
              <Select value={s.currency} onChange={(e) => set({ currency: e.target.value as CurrencyCode })} options={(Object.keys(CURRENCIES) as CurrencyCode[]).map((c) => ({ value: c, label: `${CURRENCIES[c].symbol} · ${CURRENCIES[c].label}` }))} />
            </Field>
            <Field label="Formato de data">
              <Select
                value={s.dateFormat}
                onChange={(e) => set({ dateFormat: e.target.value as Settings['dateFormat'] })}
                options={[
                  { value: 'dd/MM/yyyy', label: '18/11/2026' },
                  { value: 'dd/MM/yy', label: '18/11/26' },
                  { value: "d 'de' MMM yyyy", label: '18 de nov 2026' },
                ]}
              />
            </Field>
            <Field label="A semana começa">
              <Segmented
                block
                value={String(s.weekStartsOn) as '0' | '1'}
                onChange={(v) => set({ weekStartsOn: v === '1' ? 1 : 0 })}
                options={[
                  { value: '0', label: 'Domingo' },
                  { value: '1', label: 'Segunda' },
                ]}
              />
            </Field>
          </FormGrid>
        </Panel>
      )}

      {section === 'data' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
              <HardDrive className="size-4 text-fg-3" aria-hidden /> Onde seus dados ficam
            </h2>
            <DataLocation onSync={() => setSection('sync')} />
            <div className="h-px bg-line" />
            <h3 className="text-[14px] font-semibold text-fg">Backup</h3>
            <Switch checked={includeFiles} onChange={setIncludeFiles} label="Incluir anexos e comprovantes" />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" icon={<Download className="size-4" />} onClick={() => void exportBackup(includeFiles)}>
                Baixar backup
              </Button>
              <Button variant="secondary" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()}>
                Restaurar backup
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    await importBackup(f)
                  } catch (err) {
                    toast.error('Não foi possível restaurar', { description: err instanceof Error ? err.message.slice(0, 160) : 'Arquivo inválido.' })
                  }
                }}
              />
            </div>
          </Panel>
          <Panel className="space-y-4 p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
              <Database className="size-4 text-fg-3" aria-hidden /> Exportar e gerenciar
            </h2>
            <Link to="/importar" className="inline-flex h-9 items-center gap-2 rounded-ctl border border-line bg-surface-2 px-3.5 text-sm font-medium text-fg hover:bg-surface-3">
              <Upload className="size-4" aria-hidden /> Importar extrato do banco (OFX/CSV)
            </Link>
            <Button
              variant="secondary"
              icon={<FileSpreadsheet className="size-4" />}
              onClick={() => {
                const d = getData()
                const mv = buildMovements(d)
                const tables: ExportTable[] = [
                  {
                    name: 'Movimentações',
                    columns: [{ header: 'Data', type: 'date' }, { header: 'Descrição' }, { header: 'Tipo' }, { header: 'Valor', type: 'money' }, { header: 'Situação' }],
                    rows: mv.map((m) => [m.date, m.description, m.kind, m.sign === -1 ? -m.amount : m.amount, m.status === 'paid' ? 'Realizada' : 'Pendente']),
                  },
                  {
                    name: 'Contas',
                    columns: [{ header: 'Nome' }, { header: 'Instituição' }, { header: 'Saldo inicial', type: 'money' }],
                    rows: d.accounts.map((a) => [a.name, a.institution, a.initialBalance]),
                  },
                  {
                    name: 'Compras no cartão',
                    columns: [{ header: 'Data', type: 'date' }, { header: 'Descrição' }, { header: 'Cartão' }, { header: 'Parcelas', type: 'number' }, { header: 'Valor', type: 'money' }],
                    rows: d.cardEntries.map((e) => [e.date, e.description, d.cards.find((c) => c.id === e.cardId)?.name ?? '', e.installments, e.type === 'refund' ? -e.amount : e.amount]),
                  },
                ]
                exportXLSX(`antiliso-dados-${slugDate()}.xlsx`, tables)
              }}
            >
              Exportar tudo para Excel
            </Button>
            <Button
              variant="secondary"
              icon={<Sparkles className="size-4" />}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Carregar dados de demonstração?',
                  message: `Os dados atuais serão substituídos por dados fictícios para você explorar o app. Faça backup antes se quiser manter o que já registrou.${cloudNote()}`,
                  confirmLabel: 'Carregar demonstração',
                  tone: 'danger',
                })
                if (ok) {
                  await useFinance.getState().replaceAll(buildDemoData(today))
                  toast.success('Dados de demonstração carregados')
                }
              }}
            >
              Carregar dados de demonstração
            </Button>
            <Button
              variant="ghost"
              icon={<RotateCcw className="size-4" />}
              onClick={async () => {
                const n = await collectOrphanFiles()
                toast.success(n ? `${n} arquivo(s) sem uso removido(s)` : 'Nenhum arquivo sem uso')
              }}
            >
              Limpar anexos sem uso
            </Button>
            <div className="h-px bg-line" />
            <h3 className="text-[14px] font-semibold text-bad-ink">Zona de perigo</h3>
            <Button
              variant="danger"
              icon={<Trash2 className="size-4" />}
              onClick={async () => {
                const ok = await confirm({
                  title: 'Apagar todos os dados?',
                  message: `Contas, cartões, lançamentos, metas, investimentos e anexos serão apagados deste navegador. Isso não pode ser desfeito — baixe um backup antes.${cloudNote()}`,
                  confirmLabel: 'Apagar tudo',
                  tone: 'danger',
                })
                if (ok) {
                  await resetAllData()
                  toast.success('Todos os dados foram apagados')
                }
              }}
            >
              Apagar todos os dados
            </Button>
          </Panel>
        </div>
      )}
    </div>
  )
}

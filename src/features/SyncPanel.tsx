import {
  ArrowUpRight,
  CloudAlert,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  History,
  LoaderCircle,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unplug,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isLocalHost, QrBlock, useNetworkInfo, useQrFor } from '@/components/layout/PhoneAccess'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/Confirm'
import { Badge, Panel } from '@/components/ui/Display'
import { Field, Input } from '@/components/ui/Field'
import { Segmented } from '@/components/ui/Segmented'
import { toast } from '@/components/ui/Toast'
import type { DataCounts } from '@/data/sync/core'
import {
  chooseLink,
  connectProject,
  disconnectProject,
  discardSafetyCopy,
  pairingCode,
  parsePairingCode,
  restoreSafetyCopy,
  signIn,
  signOut,
  signUp,
  syncNow,
  useSync,
  type SyncConfig,
} from '@/data/sync/engine'
import type { LinkChoice } from '@/data/sync/syncer'
import { formatDate } from '@/lib/dates'
import { downloadBlob } from '@/lib/export'
import { cn, plural } from '@/lib/utils'
import schemaSql from '../../supabase/schema.sql?raw'

const SUPABASE_DASHBOARD = 'https://supabase.com/dashboard'

/** Copia texto mesmo fora de HTTPS (ex.: celular abrindo pelo Wi-Fi de casa). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* tenta o método antigo */
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  return ok
}

function hostOf(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function ago(iso: string | null): string {
  if (!iso) return 'ainda não sincronizou'
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  if (s < 45) return 'agora há pouco'
  const m = Math.round(s / 60)
  if (m < 60) return `há ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `há ${h} h`
  return `em ${formatDate(iso.slice(0, 10))}`
}

function countsText(c: DataCounts): string {
  const parts = [plural(c.movements, 'lançamento', 'lançamentos'), plural(c.accounts, 'conta', 'contas'), plural(c.cards, 'cartão', 'cartões')]
  if (c.other) parts.push(plural(c.other, 'outro item', 'outros itens'))
  return parts.join(' · ')
}

function Callout({ tone = 'neutral', icon, children }: { tone?: 'neutral' | 'warn' | 'bad'; icon?: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-ctl px-3 py-2.5 text-[12.5px] leading-relaxed',
        tone === 'neutral' && 'bg-surface-2 text-fg-2',
        tone === 'warn' && 'bg-[color-mix(in_oklab,var(--warn)_14%,transparent)] text-fg',
        tone === 'bad' && 'bg-[color-mix(in_oklab,var(--bad)_12%,transparent)] text-fg',
      )}
      role={tone === 'neutral' ? undefined : 'status'}
    >
      {icon && <span className="mt-px shrink-0">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="tnum flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[12px] font-semibold text-fg">{n}</span>
      <div className="min-w-0 flex-1 space-y-2 pt-0.5">
        <p className="text-[13.5px] font-medium text-fg">{title}</p>
        {children}
      </div>
    </li>
  )
}

const hint = 'text-[12.5px] leading-relaxed text-fg-3'

// ---------------------------------------------------------------------------
// 1. Configuração do projeto
// ---------------------------------------------------------------------------

function ProjectForm({ initial }: { initial?: SyncConfig | null }) {
  const [url, setUrl] = useState(initial?.url ?? '')
  const [key, setKey] = useState(initial?.key ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await connectProject(url, key)
      toast.success('Projeto conectado', { description: r.tables ? 'Agora entre ou crie sua conta.' : 'Falta rodar o código SQL (passo 2).' })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Field label="Project URL">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdefghijklmnopqrst.supabase.co" inputMode="url" autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="Chave pública" hint="Publishable key (sb_publishable_…) ou, nas chaves antigas, a “anon public”.">
        <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_…" autoComplete="off" spellCheck={false} />
      </Field>
      {error && (
        <Callout tone="bad" icon={<CloudAlert className="size-4 text-bad-ink" aria-hidden />}>
          {error}
        </Callout>
      )}
      <Button type="submit" variant="primary" loading={busy} disabled={!url.trim() || !key.trim()}>
        Conectar
      </Button>
    </form>
  )
}

function SetupView() {
  const copySql = async () => {
    const ok = await copyText(schemaSql)
    if (ok) toast.success('Código copiado', { description: 'Cole no SQL Editor do Supabase e clique em Run.' })
    else toast.error('Não consegui copiar', { description: 'Use “Baixar arquivo” e abra o .sql para copiar.' })
  }
  return (
    <Panel className="p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-ctl bg-surface-2 text-fg">
          <CloudUpload className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-fg">Os mesmos dados no PC e no celular</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
            O Antiliso continua salvando tudo neste aparelho e funcionando sem internet. Ligando a sincronização, cada mudança também vai para uma conta sua, grátis, no Supabase — e
            aparece nos outros aparelhos em segundos.
          </p>
        </div>
      </div>

      <ol className="mt-6 space-y-5">
        <Step n={1} title="Crie uma conta e um projeto no Supabase">
          <p className={hint}>Em “New project”, dê um nome (ex.: antiliso) e escolha a região South America (São Paulo). A senha do banco que ele pede não é usada aqui.</p>
          <Button size="sm" icon={<ArrowUpRight className="size-4" />} onClick={() => window.open(SUPABASE_DASHBOARD, '_blank', 'noopener')}>
            Abrir o Supabase
          </Button>
        </Step>
        <Step n={2} title="Crie as tabelas do Antiliso">
          <p className={hint}>
            No projeto, abra <strong className="text-fg-2">SQL Editor</strong> › <strong className="text-fg-2">New query</strong>, cole o código e clique em{' '}
            <strong className="text-fg-2">Run</strong>. Deve aparecer “Success. No rows returned”.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<Copy className="size-4" />} onClick={() => void copySql()}>
              Copiar código SQL
            </Button>
            <Button size="sm" variant="ghost" icon={<Download className="size-4" />} onClick={() => downloadBlob('antiliso-supabase.sql', new Blob([schemaSql], { type: 'text/plain' }))}>
              Baixar arquivo
            </Button>
          </div>
        </Step>
        <Step n={3} title="Recomendado: desligue a confirmação de e-mail">
          <p className={hint}>
            <strong className="text-fg-2">Authentication</strong> › <strong className="text-fg-2">Sign In / Providers</strong> › <strong className="text-fg-2">Email</strong> › desligue
            “Confirm email” › Save. Assim a conta funciona na hora, sem precisar abrir e-mail.
          </p>
        </Step>
        <Step n={4} title="Copie o endereço e a chave pública">
          <p className={hint}>
            Botão <strong className="text-fg-2">Connect</strong> no topo do projeto (ou <strong className="text-fg-2">Project Settings › API Keys</strong>). Cole aqui:
          </p>
          <ProjectForm />
        </Step>
      </ol>

      <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-4 text-[12px] leading-relaxed text-fg-3">
        <ShieldCheck className="mt-px size-4 shrink-0" aria-hidden />
        <p>
          Nunca cole a chave <em>secret</em> ou <em>service_role</em>. A chave pública pode ficar no app: quem protege seus dados é o login e as regras de segurança que o código SQL cria
          (cada conta só enxerga as próprias linhas).
        </p>
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// 2. Login
// ---------------------------------------------------------------------------

function SignInView() {
  const config = useSync((s) => s.config)
  const message = useSync((s) => s.message)
  const probe = useSync((s) => s.probe)
  const knownEmail = useSync((s) => s.email)
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState(knownEmail ?? '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmSent, setConfirmSent] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Digite um e-mail válido.')
    if (mode === 'up' && password.length < 8) return setError('Use uma senha com pelo menos 8 caracteres.')
    if (!password) return setError('Digite a senha.')
    setBusy(true)
    try {
      if (mode === 'in') await signIn(email, password)
      else {
        const r = await signUp(email, password)
        if (r === 'confirm') {
          setConfirmSent(email.trim())
          setMode('in')
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-fg">{knownEmail ? 'Entre de novo' : 'Entre na sua conta'}</h2>
          <p className="mt-1 text-[13px] text-fg-2">Use o mesmo e-mail e senha em todos os seus aparelhos.</p>
        </div>
        <Badge icon={<CloudCheck className="size-3.5" aria-hidden />}>{hostOf(config?.url)}</Badge>
      </div>

      <div className="mt-4 space-y-3">
        {message && (
          <Callout tone="warn" icon={<CloudAlert className="size-4" aria-hidden />}>
            {message}
          </Callout>
        )}
        {confirmSent && (
          <Callout icon={<CloudCheck className="size-4" aria-hidden />}>
            Enviamos um link de confirmação para <strong>{confirmSent}</strong>. Abra o e-mail, toque no link e depois volte aqui e toque em <strong>Entrar</strong>. (Se o link abrir uma
            página de erro, tudo bem: a confirmação já valeu.)
          </Callout>
        )}
        {probe?.autoconfirm === false && !confirmSent && mode === 'up' && (
          <Callout icon={<CloudAlert className="size-4" aria-hidden />}>
            A confirmação de e-mail está ligada nesse projeto: depois de criar a conta, você vai precisar abrir o link que chega por e-mail. Para pular isso, desligue “Confirm email” no
            Supabase (passo 3).
          </Callout>
        )}
      </div>

      <form onSubmit={submit} className="mt-4 max-w-md space-y-3" noValidate>
        <Segmented
          block
          value={mode}
          onChange={(m) => {
            setMode(m)
            setError(null)
          }}
          options={[
            { value: 'in', label: 'Entrar' },
            { value: 'up', label: 'Criar conta' },
          ]}
        />
        <Field label="E-mail">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" inputMode="email" spellCheck={false} />
        </Field>
        <Field label="Senha" hint={mode === 'up' ? 'Pelo menos 8 caracteres. Guarde bem: ela abre seus dados em qualquer aparelho.' : undefined}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
        </Field>
        {error && (
          <Callout tone="bad" icon={<CloudAlert className="size-4 text-bad-ink" aria-hidden />}>
            {error}
          </Callout>
        )}
        <Button type="submit" variant="primary" loading={busy} block>
          {mode === 'in' ? 'Entrar' : 'Criar conta e sincronizar'}
        </Button>
      </form>

      <div className="mt-5 border-t border-line pt-4">
        <Button
          size="sm"
          variant="ghost"
          icon={<Unplug className="size-4" />}
          onClick={async () => {
            const ok = await confirm({
              title: 'Trocar de projeto?',
              message: 'O Antiliso esquece o endereço e a chave deste projeto neste aparelho. Seus dados aqui continuam como estão.',
              confirmLabel: 'Trocar projeto',
            })
            if (ok) await disconnectProject()
          }}
        >
          Usar outro projeto do Supabase
        </Button>
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// 3. Primeiro vínculo com dados dos dois lados
// ---------------------------------------------------------------------------

function ChooseView() {
  const choice = useSync((s) => s.choice)
  const [pick, setPick] = useState<LinkChoice>('cloud')
  if (!choice) return null
  const options: Array<{ value: LinkChoice; title: string; text: string; badge?: string }> = [
    {
      value: 'cloud',
      title: 'Usar os dados da nuvem',
      text: `Este aparelho passa a mostrar o que já está na sua conta: ${countsText(choice.remote)}.`,
      badge: 'Recomendado para o segundo aparelho',
    },
    {
      value: 'merge',
      title: 'Juntar os dois',
      text: 'Mantém o que existe nos dois lados. Categorias com o mesmo nome viram uma só; lançamentos cadastrados nos dois aparelhos podem aparecer em dobro.',
    },
    {
      value: 'device',
      title: 'Usar os dados deste aparelho',
      text: `A nuvem é apagada e passa a ter o que está aqui: ${countsText(choice.local)}. Outros aparelhos conectados também passam a ver isso.`,
    },
  ]
  return (
    <Panel className="p-5">
      <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-fg">Este aparelho e a nuvem já têm dados</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
        Escolha como começar. Antes de trocar qualquer coisa, o Antiliso guarda uma cópia de segurança do que está neste aparelho.
        {choice.localDemo && ' Os dados deste aparelho são de demonstração.'}
      </p>
      <div role="radiogroup" aria-label="Como começar a sincronizar" className="mt-4 space-y-2">
        {options.map((o) => {
          const active = pick === o.value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setPick(o.value)}
              className={cn(
                'flex w-full items-start gap-3 rounded-card border p-3.5 text-left transition-colors duration-150',
                active ? 'border-fg bg-surface-2' : 'border-line hover:border-line-strong',
              )}
            >
              <span className={cn('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', active ? 'border-fg' : 'border-line-strong')}>
                {active && <span className="size-2 rounded-full bg-fg" />}
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-fg">
                  {o.title}
                  {o.badge && <Badge>{o.badge}</Badge>}
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-relaxed text-fg-3">{o.text}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={async () => {
            if (pick === 'device') {
              const ok = await confirm({
                title: 'Substituir os dados da nuvem?',
                message: 'O que está na sua conta será apagado e trocado pelos dados deste aparelho. Os outros aparelhos conectados também vão receber essa troca.',
                confirmLabel: 'Substituir a nuvem',
                tone: 'danger',
              })
              if (!ok) return
            }
            await chooseLink(pick)
          }}
        >
          Continuar
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Cancelar
        </Button>
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// 4. Conectado
// ---------------------------------------------------------------------------

function StatusLine() {
  const status = useSync((s) => s.status)
  const message = useSync((s) => s.message)
  const lastSyncAt = useSync((s) => s.lastSyncAt)
  const pending = useSync((s) => s.pending)
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const look =
    status === 'syncing'
      ? { icon: <RefreshCw className="size-5 animate-spin [animation-duration:1.4s]" aria-hidden />, title: 'Sincronizando…' }
      : status === 'offline'
        ? { icon: <CloudOff className="size-5" aria-hidden />, title: 'Sem internet' }
        : status === 'error'
          ? { icon: <CloudAlert className="size-5 text-bad-ink" aria-hidden />, title: 'Não foi possível sincronizar' }
          : pending > 0
            ? { icon: <CloudUpload className="size-5" aria-hidden />, title: 'Enviando alterações…' }
            : { icon: <CloudCheck className="size-5" aria-hidden />, title: 'Tudo sincronizado' }
  return (
    <div className="flex items-start gap-3" aria-live="polite">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-ctl bg-surface-2 text-fg">{look.icon}</span>
      <div className="min-w-0">
        <p className="text-[16px] font-semibold tracking-[-0.01em] text-fg">{look.title}</p>
        <p className="mt-0.5 text-[12.5px] text-fg-3">
          {status === 'idle' || status === 'syncing' ? `Última sincronização ${ago(lastSyncAt)}` : message}
          {pending > 0 && status !== 'syncing' && ` · ${plural(pending, 'alteração aguardando envio', 'alterações aguardando envio')}`}
        </p>
      </div>
    </div>
  )
}

function PairDevice({ config }: { config: SyncConfig }) {
  const local = isLocalHost()
  const info = useNetworkInfo(local)
  const base = local ? (info && info !== 'missing' ? (info.urls[0] ?? null) : null) : `${window.location.origin}${window.location.pathname}`
  const url = base ? `${base.replace(/\/+$/, '')}/#/configuracoes?secao=sincronizar&conectar=${pairingCode(config)}` : null
  const qr = useQrFor(url ?? '', Boolean(url))
  return (
    <Panel className="p-5">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
        <Smartphone className="size-4 text-fg-3" aria-hidden /> Conectar outro aparelho
      </h3>
      {url ? (
        <div className="mt-4 space-y-4">
          <QrBlock svg={qr} url={hostOf(base ?? undefined)} caption="Aponte a câmera do celular para o código (mesmo Wi-Fi, se for o endereço de casa):" />
          <ol className="space-y-1.5 text-[13px] text-fg-2">
            <li>1. O Antiliso abre no celular já com o projeto preenchido — confirme.</li>
            <li>2. Toque em Entrar com o mesmo e-mail e senha.</li>
            <li>3. Pronto: os dados chegam sozinhos. Depois, “Adicionar à Tela de Início”.</li>
          </ol>
          <Button
            size="sm"
            variant="ghost"
            icon={<Copy className="size-4" />}
            onClick={async () => ((await copyText(url)) ? toast.success('Link copiado') : toast.error('Não consegui copiar'))}
          >
            Copiar link
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-[13px] leading-relaxed text-fg-2">
          {info === null
            ? 'Procurando o endereço na rede…'
            : 'No outro aparelho, abra o Antiliso (pelo endereço publicado ou pelo Abrir Antiliso.bat na rede de casa), vá em Configurações › Sincronização e cole o mesmo Project URL e chave pública.'}
        </p>
      )}
    </Panel>
  )
}

function LinkedView() {
  const config = useSync((s) => s.config)
  const email = useSync((s) => s.email)
  const status = useSync((s) => s.status)
  const rejected = useSync((s) => s.rejected)
  const filesFailed = useSync((s) => s.filesFailed)
  const pending = useSync((s) => s.pending)
  const safetyAt = useSync((s) => s.safetyAt)
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-5">
        <Panel className="space-y-4 p-5">
          <StatusLine />
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
            <dt className="text-fg-3">Conta</dt>
            <dd className="truncate text-fg">{email}</dd>
            <dt className="text-fg-3">Projeto</dt>
            <dd className="truncate text-fg">{hostOf(config?.url)}</dd>
          </dl>
          {filesFailed && (
            <Callout tone="warn" icon={<CloudAlert className="size-4" aria-hidden />}>
              Alguns anexos ainda não foram para a nuvem. Rode de novo o código SQL completo (a parte de anexos cria o espaço “anexos” no Storage).
            </Callout>
          )}
          {rejected.length > 0 && (
            <details className="rounded-ctl bg-surface-2 px-3 py-2.5 text-[12.5px] text-fg-2">
              <summary className="cursor-pointer font-medium text-fg">{plural(rejected.length, 'item recusado pela nuvem', 'itens recusados pela nuvem')}</summary>
              <p className="mt-2 text-fg-3">Eles continuam neste aparelho. Editar o item e salvar de novo tenta enviar outra vez.</p>
              <ul className="mt-2 space-y-1">
                {rejected.slice(-8).map((r) => (
                  <li key={`${r.table}:${r.id}`} className="break-all">
                    {r.table}: {r.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            <Button icon={<RefreshCw className="size-4" />} loading={status === 'syncing'} onClick={() => syncNow()}>
              Sincronizar agora
            </Button>
          </div>
          <p className={hint}>Sincroniza sozinho a cada mudança, ao abrir o app e quando a internet volta. Tema, ocultar valores e animações ficam separados em cada aparelho.</p>
        </Panel>

        <Panel className="space-y-3 p-5">
          <h3 className="text-[15px] font-semibold text-fg">Conta neste aparelho</h3>
          {safetyAt && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-ctl bg-surface-2 px-3 py-2.5">
              <p className="flex items-center gap-2 text-[12.5px] text-fg-2">
                <History className="size-4 shrink-0 text-fg-3" aria-hidden />
                Cópia de antes da sincronização ({formatDate(safetyAt.slice(0, 10))})
              </p>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Voltar à cópia de antes da sincronização?',
                      message: 'Os dados atuais serão trocados pelos que existiam neste aparelho antes de conectar. Como a sincronização está ligada, a nuvem e os outros aparelhos também recebem essa troca.',
                      confirmLabel: 'Restaurar cópia',
                      tone: 'danger',
                    })
                    if (ok && (await restoreSafetyCopy())) toast.success('Cópia restaurada')
                  }}
                >
                  Restaurar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void discardSafetyCopy()}>
                  Descartar
                </Button>
              </div>
            </div>
          )}
          <Button
            variant="secondary"
            icon={<LogOut className="size-4" />}
            onClick={async () => {
              const ok = await confirm({
                title: 'Sair da conta neste aparelho?',
                message:
                  pending > 0
                    ? `Ainda há ${plural(pending, 'alteração', 'alterações')} sem enviar. Elas ficam só neste aparelho. Os dados daqui continuam como estão; apenas param de sincronizar.`
                    : 'Os dados daqui continuam como estão; apenas param de sincronizar. Você pode entrar de novo quando quiser.',
                confirmLabel: 'Sair',
              })
              if (ok) await signOut()
            }}
          >
            Sair da conta neste aparelho
          </Button>
        </Panel>
      </div>
      {config && <PairDevice config={config} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Link de pareamento recebido de outro aparelho
// ---------------------------------------------------------------------------

function IncomingPairing({ cfg, onDone }: { cfg: SyncConfig; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Panel className="p-5 ring-1 ring-fg/50">
      <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-fg">Conectar ao projeto {hostOf(cfg.url)}?</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
        Este link veio do QR de outro aparelho. Só continue se foi você que gerou o código — depois é só entrar com o seu e-mail e senha.
      </p>
      {error && (
        <div className="mt-3">
          <Callout tone="bad" icon={<CloudAlert className="size-4 text-bad-ink" aria-hidden />}>
            {error}
          </Callout>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          loading={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await connectProject(cfg.url, cfg.key)
              onDone()
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          Conectar
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Agora não
        </Button>
      </div>
    </Panel>
  )
}

/** Aba "Sincronização" das Configurações. */
export function SyncPanel() {
  const phase = useSync((s) => s.phase)
  const config = useSync((s) => s.config)
  const message = useSync((s) => s.message)
  const [params, setParams] = useSearchParams()
  const code = params.get('conectar')
  const incoming = useMemo(() => (code ? parsePairingCode(code) : null), [code])
  const dropCode = useCallback(
    () =>
      setParams(
        (p) => {
          const n = new URLSearchParams(p)
          n.delete('conectar')
          return n
        },
        { replace: true },
      ),
    [setParams],
  )
  const sameProject = Boolean(incoming && config && config.url === incoming.url && config.key === incoming.key)
  useEffect(() => {
    if (code && (!incoming || sameProject)) dropCode()
  }, [code, incoming, sameProject, dropCode])

  return (
    <div className="max-w-5xl space-y-5">
      {incoming && !sameProject && phase !== 'linked' && <IncomingPairing cfg={incoming} onDone={dropCode} />}
      {phase === 'off' && <SetupView />}
      {phase === 'signin' && <SignInView />}
      {phase === 'choose' && <ChooseView />}
      {phase === 'linked' && <LinkedView />}
      {phase === 'working' && (
        <Panel className="flex items-center gap-3 p-5 text-[13.5px] text-fg-2">
          <LoaderCircle className="size-5 animate-spin text-fg" aria-hidden />
          {message ?? 'Conectando…'}
        </Panel>
      )}
    </div>
  )
}

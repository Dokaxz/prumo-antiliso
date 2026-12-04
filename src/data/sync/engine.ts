import type { SupabaseClient } from '@supabase/supabase-js'
import { create } from 'zustand'
import type { AppData, ID } from '@/domain/model'
import { nowStamp } from '@/lib/utils'
import { localRepository } from '../localRepository'
import type { ChangeSet, StoredFile } from '../repository'
import { getData, peekPending, settle, useFinance } from '../store'
import { useUI } from '../ui'
import { countData, hasMeaningfulData, type DataCounts, type Rejected, type RemoteSnapshot } from './core'
import { asSyncError, SyncError } from './remote'
import { Syncer, type LinkChoice, type SyncHost, type SyncState } from './syncer'

/**
 * Controlador da sincronização com o Supabase: configuração, login, primeiro vínculo,
 * ciclos automáticos (ao mudar algo, ao voltar para o app, ao reconectar e a cada 45 s)
 * e o estado que a tela mostra.
 */

export interface SyncConfig {
  url: string
  key: string
}

export interface ProbeResult {
  /** true = o Supabase não exige confirmar o e-mail (entra direto ao criar a conta). */
  autoconfirm: boolean | null
  /** As tabelas do Antiliso já existem no projeto. */
  tables: boolean
}

export type SyncPhase = 'off' | 'signin' | 'working' | 'choose' | 'linked'
export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncView {
  phase: SyncPhase
  status: SyncStatus
  message: string | null
  config: SyncConfig | null
  email: string | null
  lastSyncAt: string | null
  pending: number
  rejected: Rejected[]
  filesFailed: boolean
  choice: { local: DataCounts; remote: DataCounts; localDemo: boolean } | null
  safetyAt: string | null
  probe: ProbeResult | null
}

export const useSync = create<SyncView>()(() => ({
  phase: 'off',
  status: 'idle',
  message: null,
  config: null,
  email: null,
  lastSyncAt: null,
  pending: 0,
  rejected: [],
  filesFailed: false,
  choice: null,
  safetyAt: null,
  probe: null,
}))

const CONFIG_KEY = 'prumo:sync-config'
const USER_KEY = 'prumo:sync-user'
const AUTH_STORAGE_KEY = 'prumo:sync-auth'
const STATE_KEY = 'sync'
const SAFETY_KEY = 'sync-backup'
const OFFLINE_MSG = 'Sem internet. Tudo continua salvo aqui e vai para a nuvem quando a conexão voltar.'

type AuthUser = { id: string; email?: string | null }

function readLS<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeLS(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* sem localStorage */
  }
}

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

/** Aceita "https://abc.supabase.co", "abc.supabase.co" ou só o id do projeto. */
export function normalizeUrl(raw: string): string | null {
  let s = raw.trim()
  if (!s) return null
  if (/^[a-z0-9]{20}$/.test(s)) return `https://${s}.supabase.co`
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`
  try {
    const u = new URL(s)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    if (u.protocol !== 'https:' && !local) return null
    return u.origin
  } catch {
    return null
  }
}

function jwtRole(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1]
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=')
    return (JSON.parse(atob(b64)) as { role?: string }).role ?? null
  } catch {
    return null
  }
}

/** Recusa a chave secreta: o app só deve receber a chave pública. */
export function keyProblem(raw: string): string | null {
  const k = raw.trim()
  if (!k) return 'Cole a chave pública do projeto.'
  if (/^sb_secret_/i.test(k)) return 'Essa é a chave SECRETA — nunca cole ela aqui. Use a “Publishable key” (começa com sb_publishable_).'
  if (/^eyJ/.test(k)) {
    if (jwtRole(k) === 'service_role') return 'Essa é a chave service_role (secreta) — nunca cole ela aqui. Use a “anon public”.'
    return null
  }
  if (/^sb_publishable_/i.test(k)) return null
  return 'Chave não reconhecida. Copie a “Publishable key” (começa com sb_publishable_) ou a “anon public” (começa com eyJ).'
}

export function loadConfig(): SyncConfig | null {
  const saved = readLS<SyncConfig>(CONFIG_KEY)
  if (saved?.url && saved.key) return saved
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key) return { url: normalizeUrl(url) ?? url, key }
  return null
}

/** Confere se o endereço e a chave funcionam e se as tabelas já foram criadas. */
export async function probe(cfg: SyncConfig): Promise<ProbeResult> {
  const headers: Record<string, string> = { apikey: cfg.key }
  if (cfg.key.startsWith('eyJ')) headers.Authorization = `Bearer ${cfg.key}`
  let res: Response
  try {
    res = await fetch(`${cfg.url}/auth/v1/settings`, { headers })
  } catch {
    throw new SyncError('offline', 'Não consegui falar com esse endereço. Confira o Project URL e a internet.')
  }
  if (res.status === 401 || res.status === 403) throw new SyncError('auth', 'O Supabase não aceitou a chave. Copie de novo a Publishable key (ou a anon public).')
  if (!res.ok) throw new SyncError('server', `Esse endereço respondeu com erro ${res.status}. Confira o Project URL.`)
  const info = (await res.json().catch(() => null)) as { mailer_autoconfirm?: boolean } | null
  let tables = false
  try {
    const t = await fetch(`${cfg.url}/rest/v1/user_settings?select=user_id&limit=1`, { headers })
    // 404 = tabela inexistente; 401/403 = existe, só não é visível sem login.
    tables = t.ok || t.status === 401 || t.status === 403
  } catch {
    tables = false
  }
  return { autoconfirm: typeof info?.mailer_autoconfirm === 'boolean' ? info.mailer_autoconfirm : null, tables }
}

/** Texto que vai no QR para outro aparelho (endereço + chave pública; nada secreto). */
export function pairingCode(cfg: SyncConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ u: cfg.url, k: cfg.key }))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function parsePairingCode(code: string): SyncConfig | null {
  try {
    const b64 = code.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(code.length / 4) * 4, '=')
    const bin = atob(b64)
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
    const o = JSON.parse(json) as { u?: string; k?: string }
    const url = o.u ? normalizeUrl(o.u) : null
    if (!url || !o.k || keyProblem(o.k)) return null
    return { url, key: o.k }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Estado interno
// ---------------------------------------------------------------------------

let mod: typeof import('./supabaseRemote') | null = null
let client: SupabaseClient | null = null
let clientFor = ''
let syncer: Syncer | null = null
let pendingLink: { user: AuthUser; snap: RemoteSnapshot } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let timerAt = 0
let running = false
let again = false
let forceFiles = false
let backoff = 0
let holdUntil = 0
let authRetried = false
let listening = false
let started = false
let persistTimer: ReturnType<typeof setTimeout> | undefined

const host: SyncHost = {
  getData,
  applyFromCloud: (data) => useFinance.getState().replaceAll(data, { fromCloud: true }),
  pendingLocal: () => {
    const p = peekPending()
    return { upserts: p.upserts, deletes: p.deletes }
  },
  settle,
  getFile: (id) => localRepository().getFile(id),
  listFileIds: () => localRepository().listFileIds(),
  afterRemoteApply: () => {
    useFinance.getState().runAutomations(useUI.getState().today)
  },
}

async function loadModule() {
  mod ??= await import('./supabaseRemote')
  return mod
}

async function getClient(cfg: SyncConfig): Promise<SupabaseClient> {
  const m = await loadModule()
  const id = `${cfg.url}|${cfg.key}`
  if (!client || clientFor !== id) {
    client = m.createSupabaseClient(cfg.url, cfg.key, AUTH_STORAGE_KEY)
    clientFor = id
    client.auth.onAuthStateChange((event) => {
      // Sessão encerrada fora do nosso controle (ex.: senha trocada em outro aparelho).
      if (event === 'SIGNED_OUT' && useSync.getState().phase === 'linked') setTimeout(() => needSignin(), 0)
    })
  }
  return client
}

async function liveSession(c: SupabaseClient) {
  const { data, error } = await c.auth.getSession()
  if (data.session) return data.session
  if (error && (error.name === 'AuthRetryableFetchError' || (error as { status?: number }).status === 0)) throw new SyncError('offline', OFFLINE_MSG)
  return null
}

function persistSoon() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = undefined
    void persistNow()
  }, 30)
}

async function persistNow() {
  const s = syncer
  if (!s) return
  try {
    await localRepository().setKey(STATE_KEY, s.state)
  } catch (err) {
    console.warn('[sync] não foi possível gravar o estado', err)
  }
  if (syncer === s) useSync.setState({ pending: s.pendingCount(), rejected: s.state.rejected })
}

async function makeSyncer(c: SupabaseClient, state: SyncState): Promise<Syncer> {
  const m = await loadModule()
  const s = new Syncer(new m.SupabaseRemote(c, state.userId), host, state)
  s.onChange = persistSoon
  return s
}

function clearTimer() {
  clearTimeout(timer)
  timer = undefined
  timerAt = 0
}

function schedule(ms: number) {
  const at = Date.now() + ms
  if (timer && timerAt <= at) return
  clearTimeout(timer)
  timerAt = at
  timer = setTimeout(() => {
    timer = undefined
    timerAt = 0
    void runCycle()
  }, ms)
}

/** Gatilhos automáticos respeitam a espera depois de erros. */
function poke(ms = 300) {
  if (Date.now() >= holdUntil) schedule(ms)
}

function attachListeners() {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('online', () => {
    holdUntil = 0
    poke(400)
  })
  window.addEventListener('offline', () => {
    if (useSync.getState().phase === 'linked') useSync.setState({ status: 'offline', message: OFFLINE_MSG })
  })
  window.addEventListener('focus', () => poke())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') poke()
  })
  window.setInterval(() => {
    if (document.visibilityState === 'visible') poke(0)
  }, 45_000)
}

function needSignin(message = 'Sua sessão expirou. Entre de novo para continuar sincronizando — nada do que está aqui se perde.') {
  clearTimer()
  useSync.setState({ phase: 'signin', status: 'idle', message })
}

function linkFailed(err: unknown) {
  const e = asSyncError(err)
  pendingLink = null
  useSync.setState({ phase: 'signin', status: 'idle', choice: null, message: e.message })
  if (e.detail) console.warn('[sync]', e.detail)
}

async function runCycle(): Promise<void> {
  const s = syncer
  if (!s || useSync.getState().phase !== 'linked') return
  if (running) {
    again = true
    return
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    useSync.setState({ status: 'offline', message: OFFLINE_MSG })
    return
  }
  running = true
  useSync.setState({ status: 'syncing' })
  try {
    const cfg = loadConfig()
    if (!cfg) throw new SyncError('auth', 'A sincronização perdeu a configuração. Conecte de novo.')
    const c = await getClient(cfg)
    const session = await liveSession(c)
    if (!session) return needSignin()
    if (session.user.id !== s.state.userId) return needSignin('Você entrou com outra conta. Entre de novo com a conta deste aparelho.')
    const report = await s.cycle({ forceFiles })
    forceFiles = false
    backoff = 0
    holdUntil = 0
    authRetried = false
    if (syncer === s)
      useSync.setState({ status: 'idle', message: null, lastSyncAt: s.state.lastSyncAt, filesFailed: report.filesFailed, rejected: s.state.rejected, pending: s.pendingCount() })
    if (report.retry) again = true
  } catch (err) {
    await onCycleError(err)
  } finally {
    running = false
    persistSoon()
    if (again) {
      again = false
      schedule(300)
    }
  }
}

async function onCycleError(err: unknown) {
  const e = asSyncError(err)
  if (e.detail) console.warn('[sync]', e.detail)
  if (e.kind === 'offline') {
    useSync.setState({ status: 'offline', message: OFFLINE_MSG })
    holdUntil = Date.now() + 20_000
    schedule(30_000)
    return
  }
  if (e.kind === 'auth') {
    if (!authRetried && client) {
      authRetried = true
      const { error } = await client.auth.refreshSession().catch((x: unknown) => ({ error: x }))
      if (!error) {
        schedule(500)
        return
      }
    }
    needSignin(e.message)
    return
  }
  backoff = Math.min(Math.max(backoff * 2, 5_000), 300_000)
  const wait = e.kind === 'schema' ? 120_000 : backoff
  holdUntil = Date.now() + wait
  useSync.setState({ status: 'error', message: e.message })
  schedule(wait)
}

// ---------------------------------------------------------------------------
// Vínculo
// ---------------------------------------------------------------------------

async function saveSafetyCopy(data: AppData) {
  const at = nowStamp()
  await localRepository().setKey(SAFETY_KEY, { at, data })
  useSync.setState({ safetyAt: at })
}

async function resumeOrLink(c: SupabaseClient, user: AuthUser): Promise<void> {
  writeLS(USER_KEY, { id: user.id, email: user.email ?? null })
  authRetried = false
  if (syncer && syncer.state.userId === user.id) {
    useSync.setState({ phase: 'linked', message: null, email: user.email ?? syncer.state.email })
    schedule(0)
    return
  }
  const saved = await localRepository()
    .getKey<SyncState>(STATE_KEY)
    .catch(() => null)
  if (saved?.v === 1 && saved.userId === user.id && saved.linkedAt) {
    syncer = await makeSyncer(c, saved)
    useSync.setState({ phase: 'linked', message: null, email: user.email ?? saved.email, lastSyncAt: saved.lastSyncAt, pending: syncer.pendingCount(), rejected: saved.rejected })
    schedule(0)
    return
  }
  syncer = null
  useSync.setState({ phase: 'working', message: 'Preparando a sincronização…', email: user.email ?? null })
  const m = await loadModule()
  const { snap, auto } = await Syncer.prepare(new m.SupabaseRemote(c, user.id), host)
  if (auto) return finishLink(c, user, auto, snap)
  pendingLink = { user, snap }
  const local = getData()
  useSync.setState({ phase: 'choose', message: null, choice: { local: countData(local), remote: countData(snap.collections), localDemo: local.meta.demo } })
}

async function finishLink(c: SupabaseClient, user: AuthUser, choice: LinkChoice, snap: RemoteSnapshot): Promise<void> {
  const local = getData()
  if (choice !== 'device' && hasMeaningfulData(local)) await saveSafetyCopy(local)
  const s = await makeSyncer(c, Syncer.newState(user.id, user.email ?? ''))
  await s.link(choice, snap)
  syncer = s
  pendingLink = null
  await persistNow()
  useSync.setState({ phase: 'linked', choice: null, message: null, email: user.email ?? null, pending: s.pendingCount(), rejected: [], status: 'idle' })
  schedule(0)
}

// ---------------------------------------------------------------------------
// API usada pela tela e pelo repositório
// ---------------------------------------------------------------------------

/** Chamado uma vez quando o app termina de carregar os dados locais. */
export async function startSync(): Promise<void> {
  if (started) return
  started = true
  const safety = await localRepository()
    .getKey<{ at: string }>(SAFETY_KEY)
    .catch(() => null)
  const cfg = loadConfig()
  useSync.setState({ config: cfg, safetyAt: safety?.at ?? null })
  if (!cfg) return void useSync.setState({ phase: 'off' })
  attachListeners()
  const user = readLS<AuthUser>(USER_KEY)
  if (!user) return void useSync.setState({ phase: 'signin' })
  useSync.setState({ email: user.email ?? null })
  const saved = await localRepository()
    .getKey<SyncState>(STATE_KEY)
    .catch(() => null)
  try {
    const c = await getClient(cfg)
    if (saved?.v === 1 && saved.userId === user.id && saved.linkedAt) {
      syncer = await makeSyncer(c, saved)
      useSync.setState({ phase: 'linked', lastSyncAt: saved.lastSyncAt, pending: syncer.pendingCount(), rejected: saved.rejected })
      schedule(200)
      return
    }
    // Logado, mas este aparelho ainda não está vinculado (ex.: os dados do navegador foram limpos).
    useSync.setState({ phase: 'working', message: 'Conectando…' })
    const session = await liveSession(c)
    if (!session) return needSignin('Entre com sua conta para sincronizar.')
    await resumeOrLink(c, session.user)
  } catch (err) {
    linkFailed(err)
  }
}

/** Passo "Conectar": valida endereço e chave, testa o projeto e guarda a configuração. */
export async function connectProject(rawUrl: string, rawKey: string): Promise<ProbeResult> {
  const url = normalizeUrl(rawUrl)
  if (!url) throw new Error('Endereço inválido. Ele é parecido com https://abcdefghijklmnopqrst.supabase.co')
  const key = rawKey.trim()
  const problem = keyProblem(key)
  if (problem) throw new Error(problem)
  const cfg = { url, key }
  const result = await probe(cfg)
  writeLS(CONFIG_KEY, cfg)
  client = null
  clientFor = ''
  attachListeners()
  useSync.setState({
    config: cfg,
    phase: 'signin',
    probe: result,
    message: result.tables ? null : 'Conectou, mas as tabelas ainda não existem nesse projeto: rode o código SQL (passo 2) antes de entrar.',
  })
  return result
}

export async function signIn(email: string, password: string): Promise<void> {
  const cfg = loadConfig()
  if (!cfg) throw new Error('Conecte o projeto do Supabase primeiro.')
  const c = await getClient(cfg)
  const m = await loadModule()
  const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password })
  if (error || !data.user) throw new Error(m.authMessage(error))
  try {
    await resumeOrLink(c, data.user)
  } catch (err) {
    linkFailed(err)
  }
}

/** Cria a conta. Devolve 'confirm' se o Supabase exigir confirmar o e-mail antes. */
export async function signUp(email: string, password: string): Promise<'linked' | 'confirm'> {
  const cfg = loadConfig()
  if (!cfg) throw new Error('Conecte o projeto do Supabase primeiro.')
  const c = await getClient(cfg)
  const m = await loadModule()
  const { data, error } = await c.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
  })
  if (error) throw new Error(m.authMessage(error))
  if (!data.session || !data.user) return 'confirm'
  try {
    await resumeOrLink(c, data.user)
  } catch (err) {
    linkFailed(err)
  }
  return 'linked'
}

/** Primeiro vínculo com dados dos dois lados: aplica a escolha do usuário. */
export async function chooseLink(choice: LinkChoice): Promise<void> {
  const p = pendingLink
  const cfg = loadConfig()
  if (!p || !cfg) return
  useSync.setState({ phase: 'working', message: 'Preparando a sincronização…' })
  try {
    await finishLink(await getClient(cfg), p.user, choice, p.snap)
  } catch (err) {
    linkFailed(err)
  }
}

/** Sai da conta neste aparelho. Os dados locais ficam; só param de sincronizar. */
export async function signOut(): Promise<void> {
  clearTimer()
  clearTimeout(persistTimer)
  persistTimer = undefined
  syncer = null
  pendingLink = null
  writeLS(USER_KEY, null)
  await localRepository()
    .deleteKey(STATE_KEY)
    .catch(() => undefined)
  useSync.setState({
    phase: loadConfig() ? 'signin' : 'off',
    status: 'idle',
    message: null,
    email: null,
    lastSyncAt: null,
    pending: 0,
    rejected: [],
    choice: null,
    filesFailed: false,
  })
  try {
    await client?.auth.signOut({ scope: 'local' })
  } catch {
    /* sem internet: a sessão local já foi descartada */
  }
}

/** Esquece o projeto do Supabase neste aparelho. */
export async function disconnectProject(): Promise<void> {
  await signOut()
  writeLS(CONFIG_KEY, null)
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY)
  } catch {
    /* ignore */
  }
  client = null
  clientFor = ''
  const cfg = loadConfig()
  useSync.setState({ config: cfg, phase: cfg ? 'signin' : 'off', probe: null })
}

/** Botão "Sincronizar agora". */
export function syncNow(): void {
  if (!syncer) return
  forceFiles = true
  holdUntil = 0
  schedule(0)
}

export function isLinked(): boolean {
  return syncer !== null && useSync.getState().phase === 'linked'
}

/** Repositório → fila: cada gravação local entra para envio. */
export function recordLocalChanges(changes: ChangeSet): void {
  const s = syncer
  if (!s) return
  if (s.record(changes)) schedule(1500)
}

export function noteFileSaved(id: ID): void {
  if (!syncer) return
  syncer.queueFile(id)
  schedule(1500)
}

export function noteFileDeleted(id: ID): void {
  if (!syncer) return
  syncer.queueFileDelete(id)
  schedule(1500)
}

/** Anexo que não está neste aparelho: baixa da nuvem e guarda uma cópia local. */
export async function fetchRemoteFile(id: ID): Promise<StoredFile | null> {
  const s = syncer
  if (!s) return null
  try {
    const f = await s.remote.downloadFile(id)
    if (f) await localRepository().putFile(id, f).catch(() => undefined)
    return f
  } catch {
    return null
  }
}

/** Volta os dados guardados antes do primeiro vínculo (com a sincronização ligada, substitui também a nuvem). */
export async function restoreSafetyCopy(): Promise<boolean> {
  const copy = await localRepository().getKey<{ at: string; data: AppData }>(SAFETY_KEY)
  if (!copy) return false
  await useFinance.getState().replaceAll(copy.data)
  return true
}

export async function discardSafetyCopy(): Promise<void> {
  await localRepository().deleteKey(SAFETY_KEY)
  useSync.setState({ safetyAt: null })
}

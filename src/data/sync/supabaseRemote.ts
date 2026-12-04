import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { StoredFile } from '../repository'
import type { Row } from './mapping'
import { SyncError, type RemoteSettings, type RemoteStore, type RevisionExtra } from './remote'

/**
 * Implementação real do servidor (Supabase). Carregada sob demanda: quem não liga a
 * sincronização nunca baixa este código.
 */

export const BUCKET = 'anexos'
const PAGE = 1000

export function createSupabaseClient(url: string, key: string, storageKey: string): SupabaseClient {
  return createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey },
  })
}

interface PgError {
  message?: string
  code?: string
  details?: string | null
}

const NETWORK = /failed to fetch|networkerror|load failed|network request failed|fetcherror/i

/** Traduz um erro do PostgREST para o tipo de falha da sincronização. */
export function pgError(error: PgError, status: number, what: string): SyncError {
  const code = error.code ?? ''
  const msg = error.message ?? ''
  const detail = `${what}: ${code} ${msg}`.trim()
  if (status === 0 || (!code && NETWORK.test(msg))) return new SyncError('offline', 'Sem conexão com a internet.', detail)
  if (status === 401 || /^PGRST30\d$/.test(code) || /jwt/i.test(msg)) return new SyncError('auth', 'Sua sessão expirou. Entre de novo para continuar sincronizando.', detail)
  if (code === '42501' && /row-level security/i.test(msg)) return new SyncError('data', 'Linha recusada pela regra de segurança.', detail)
  if (['PGRST204', 'PGRST205', '42P01', '42703', '42501'].includes(code) || status === 404)
    return new SyncError('schema', 'As tabelas do Antiliso não estão completas no Supabase. Rode de novo o código SQL (passo 2).', detail)
  if (/^2[23]/.test(code) || status === 400 || status === 409) return new SyncError('data', msg || 'Linha recusada pelo banco.', detail)
  return new SyncError('server', `O Supabase respondeu com erro${status ? ` ${status}` : ''}. Tentando de novo em instantes.`, detail)
}

function storageError(error: { message?: string; statusCode?: string; status?: number }): SyncError {
  const msg = error.message ?? ''
  if (NETWORK.test(msg)) return new SyncError('offline', 'Sem conexão com a internet.', msg)
  if (error.status === 401 || error.statusCode === '401' || /jwt/i.test(msg)) return new SyncError('auth', 'Sua sessão expirou.', msg)
  return new SyncError('storage', 'Não foi possível sincronizar um anexo.', msg)
}

export class SupabaseRemote implements RemoteStore {
  readonly userId: string
  private readonly sb: SupabaseClient

  constructor(sb: SupabaseClient, userId: string) {
    this.sb = sb
    this.userId = userId
  }

  private async pages(table: string, columns: string): Promise<Row[]> {
    const out: Row[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error, status } = await this.sb.from(table).select(columns).order('seq').range(from, from + PAGE - 1)
      if (error) throw pgError(error, status, table)
      const rows = (data ?? []) as unknown as Row[]
      out.push(...rows)
      if (rows.length < PAGE) break
    }
    return out
  }

  selectAll(table: string): Promise<Row[]> {
    return this.pages(table, '*')
  }

  async selectIds(table: string): Promise<string[]> {
    return (await this.pages(table, 'id')).map((r) => String(r.id))
  }

  async upsert(table: string, rows: Row[]): Promise<void> {
    const { error, status } = await this.sb.from(table).upsert(rows, { onConflict: 'id' })
    if (error) throw pgError(error, status, table)
  }

  async remove(table: string, ids: string[]): Promise<void> {
    const { error, status } = await this.sb.from(table).delete().in('id', ids)
    if (error) throw pgError(error, status, table)
  }

  async getRevision(): Promise<string | null> {
    const { data, error, status } = await this.sb.from('user_settings').select('rev').eq('user_id', this.userId).maybeSingle()
    if (error) throw pgError(error, status, 'user_settings')
    return (data as { rev?: string } | null)?.rev || null
  }

  async getSettings(): Promise<RemoteSettings | null> {
    const { data, error, status } = await this.sb.from('user_settings').select('settings, meta, rev').eq('user_id', this.userId).maybeSingle()
    if (error) throw pgError(error, status, 'user_settings')
    if (!data) return null
    const row = data as { settings: unknown; meta: unknown; rev?: string }
    return { settings: row.settings, meta: row.meta, rev: row.rev || null }
  }

  async casRevision(expected: string, rev: string, extra: RevisionExtra): Promise<boolean> {
    const { data, error, status } = await this.sb
      .from('user_settings')
      .update({ ...extra, rev, updated_at: new Date().toISOString() })
      .eq('user_id', this.userId)
      .eq('rev', expected)
      .select('rev')
    if (error) throw pgError(error, status, 'user_settings')
    return (data?.length ?? 0) > 0
  }

  async forceRevision(rev: string, extra: RevisionExtra): Promise<void> {
    const payload = { ...extra, rev, updated_at: new Date().toISOString() }
    const upd = await this.sb.from('user_settings').update(payload).eq('user_id', this.userId).select('rev')
    if (upd.error) throw pgError(upd.error, upd.status, 'user_settings')
    if (upd.data?.length) return
    const ins = await this.sb.from('user_settings').upsert({ settings: {}, meta: {}, ...payload, user_id: this.userId }, { onConflict: 'user_id' })
    if (ins.error) throw pgError(ins.error, ins.status, 'user_settings')
  }

  private path(id: string): string {
    return `${this.userId}/${id}`
  }

  async uploadFile(id: string, file: StoredFile): Promise<void> {
    const { error } = await this.sb.storage.from(BUCKET).upload(this.path(id), file.blob, { upsert: true, contentType: file.type || 'application/octet-stream' })
    if (error) throw storageError(error)
  }

  async downloadFile(id: string): Promise<StoredFile | null> {
    const { data, error } = await this.sb.storage.from(BUCKET).download(this.path(id))
    if (error) {
      const e = error as { message?: string; statusCode?: string; status?: number }
      if (e.status === 404 || e.statusCode === '404' || /not found/i.test(e.message ?? '')) return null
      throw storageError(e)
    }
    return { blob: data, name: id, type: data.type || 'application/octet-stream' }
  }

  async deleteFiles(ids: string[]): Promise<void> {
    const { error } = await this.sb.storage.from(BUCKET).remove(ids.map((id) => this.path(id)))
    if (error) throw storageError(error)
  }
}

/** Mensagens de login em português. */
export function authMessage(err: { message?: string; code?: string; status?: number; name?: string } | null | undefined): string {
  if (!err) return 'Não foi possível entrar.'
  const code = err.code ?? ''
  const msg = err.message ?? ''
  if (err.name === 'AuthRetryableFetchError' || NETWORK.test(msg)) return 'Sem conexão com o Supabase. Confira a internet.'
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg))
    return 'Falta confirmar o e-mail: abra o link que chegou na sua caixa de entrada e depois toque em Entrar.'
  if (code === 'user_already_exists' || /already registered|already exists/i.test(msg)) return 'Esse e-mail já tem conta. Use “Entrar”.'
  if (code === 'weak_password' || /password should|at least \d+ characters|password is too/i.test(msg)) return 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.'
  if (code.startsWith('over_') || /rate limit|too many/i.test(msg)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  if (code === 'signup_disabled' || /signups not allowed/i.test(msg)) return 'O cadastro de novos usuários está desligado neste projeto do Supabase.'
  if (code === 'email_address_invalid' || /invalid.*email|email.*invalid|unable to validate email/i.test(msg)) return 'E-mail inválido.'
  if (err.status === 401 || /invalid api key|no api key/i.test(msg)) return 'A chave pública não foi aceita. Copie de novo a Publishable key (ou a anon).'
  return msg || 'Não foi possível entrar.'
}

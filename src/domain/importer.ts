import { diffDays, type ISODate, type MonthKey } from '@/lib/dates'
import type { Cents } from '@/lib/money'
import type { RawTx } from '@/lib/statement'
import { normalize, nowStamp, uid } from '@/lib/utils'
import { buildInvoices, invoiceKeyForDate } from './invoices'
import type { AppData, CardEntry, CategoryKind, ID, InvoicePayment, PaymentMethod, Transaction, Transfer } from './model'

/**
 * IMPORTAÇÃO DE EXTRATOS
 * Transforma as linhas do arquivo do banco em lançamentos do Antiliso, respeitando as regras:
 *  - pagamento de fatura no extrato da conta vira "pagamento de fatura" (não é despesa);
 *  - aplicações/resgates são separados (não são receita nem despesa);
 *  - pagamento recebido na fatura do cartão não é estorno;
 *  - cada lançamento guarda um importId: importar o mesmo arquivo de novo não duplica.
 */

export type ImportTarget = { kind: 'account'; id: ID } | { kind: 'card'; id: ID }

export type RowType = 'expense' | 'income' | 'invoice_payment' | 'transfer_out' | 'transfer_in' | 'purchase' | 'refund' | 'skip'

export const ROW_TYPE_LABEL: Record<RowType, string> = {
  expense: 'Despesa',
  income: 'Receita',
  invoice_payment: 'Pagamento de fatura',
  transfer_out: 'Transferência enviada',
  transfer_in: 'Transferência recebida',
  purchase: 'Compra',
  refund: 'Estorno / crédito',
  skip: 'Não importar',
}

export const ACCOUNT_ROW_TYPES: RowType[] = ['expense', 'income', 'invoice_payment', 'transfer_out', 'transfer_in', 'skip']
export const CARD_ROW_TYPES: RowType[] = ['purchase', 'refund', 'skip']

export interface PreviewRow {
  key: string
  importId: string
  date: ISODate
  description: string
  amount: Cents
  /** +1 entrada/crédito, −1 saída/débito (já normalizado). */
  sign: 1 | -1
  type: RowType
  categoryId: string
  selected: boolean
  status: 'new' | 'imported' | 'maybe_duplicate'
  note?: string
  installment?: { current: number; total: number; base: string }
  payCardId?: ID
  transferAccountId?: ID
}

// ---------------------------------------------------------------------------
// Texto e categorias
// ---------------------------------------------------------------------------

const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com', 'na', 'no', 'a', 'o'])
const ACRONYMS = new Set(['iof', 'ted', 'doc', 'cpf', 'cnpj', 'ltda', 'sa', 'me', 'mei', 'ipva', 'iptu', 'fgts', 'inss', 'cdb', 'lci', 'lca', 'fii', 'etf', 'vr', 'va', 'rj', 'sp', 'mg', 'pr', 'rs', 'sc', 'ba', 'df'])

/** Deixa descrições em CAIXA ALTA mais legíveis ("PADARIA PAO QUENTE" → "Padaria Pao Quente"). */
export function prettify(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, '')
  if (letters.length < 3 || letters !== letters.toUpperCase()) return t
  return t
    .toLowerCase()
    .split(' ')
    .map((w, i) => (ACRONYMS.has(w) ? w.toUpperCase() : i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}

const RULES: Array<[RegExp, string, CategoryKind]> = [
  [/tarifa|\biof\b|juros|anuidade|encargo|multa|cesta de servicos|seguro prestamista|imposto|tributo/, 'Tarifas e encargos', 'expense'],
  [/mercado ?livre|mercadolivre|mercado pago|shopee|amazon(?! prime)|magalu|magazine luiza|americanas|shein|aliexpress|renner|riachuelo|\bc ?& ?a\b|zara|netshoes|centauro|casas bahia|leroy|decathlon/, 'Compras', 'expense'],
  [/netflix|spotify|prime video|amazon prime|disney|hbo|youtube|deezer|globoplay|paramount|apple\.com|icloud|google one|crunchyroll|game pass|playstation plus|chatgpt|openai|canva|adobe|microsoft 365|office 365/, 'Assinaturas', 'expense'],
  [/supermerc|mercado|mercadinho|atacad|assai|carrefour|hortifrut|sacolao|hipermerc|pao de acucar|makro|quitanda|acougue|emporio/, 'Mercado', 'expense'],
  [/restaur|lanchon|lanche|burger|burguer|pizza|ifood|padaria|panific|\bcafe|sushi|acai|rappi|mcdonald|\bbk\b|subway|habib|outback|churrasc|\bbar\b|boteco|doceria|sorvet|confeit/, 'Alimentação', 'expense'],
  [/\buber\b|\b99\b|99pop|cabify|posto|combust|gasolin|shell|ipiranga|petrobras|estacion|pedagio|sem parar|conectcar|veloe|metro|onibus|bilhete unico|cptm|detran|ipva|oficina|autopecas/, 'Transporte', 'expense'],
  [/farmac|drogari|droga|raia|pacheco|panvel|hospital|clinic|laborat|unimed|amil|hapvida|odont|dentist|medic|exame|psicolog|fisioter|academia|smart ?fit|gympass|wellhub/, 'Saúde', 'expense'],
  [/aluguel|condominio|energia|eletric|enel|cemig|copel|celesc|neoenergia|equatorial|coelba|sabesp|copasa|sanepar|cedae|\bagua\b|esgoto|comgas|naturgy|internet|\bvivo\b|\bclaro\b|\btim\b|iptu|imobiliaria/, 'Moradia', 'expense'],
  [/escola|colegio|faculdade|universidade|curso|udemy|alura|coursera|duolingo|livraria|papelaria|mensalidade/, 'Educação', 'expense'],
  [/cinema|cinemark|ingresso|sympla|eventim|teatro|steam|playstation|nintendo|xbox|viagem|hotel|pousada|airbnb|booking|decolar|latam|parque/, 'Lazer', 'expense'],
  [/apple|samsung|kabum|dell|lenovo|xiaomi|pichau|terabyte|eletronic|informatica|celular/, 'Tecnologia', 'expense'],
  [/salario|folha de pag|pro.?labore|vencimentos|remuneracao/, 'Salário', 'income'],
  [/estagio|bolsa aux|bolsa de/, 'Bolsa de estágio', 'income'],
  [/rendimento|rend pago|juros sobre|dividendo|\bjcp\b/, 'Rendimentos', 'income'],
  [/reembolso|estorno|devolucao|cashback/, 'Reembolsos', 'income'],
  [/freela|honorario|servico prestado/, 'Freelance', 'income'],
]

const INVOICE_PAYMENT = /(pagamento|pgto|pagto|pag)\.?\s*(de\s*|da\s*)?(fatura|cartao)|fatura\s*(do\s*)?cart|debito\s*automatico\s*(da\s*)?fatura|\bpag fat/
const CARD_PAYMENT_RECEIVED = /pagamento|pgto|pagto|pag\.? recebido|credito de pagamento/
const INVESTMENT = /aplicac|\baplic\b|resgate|\bcdb\b|\blci\b|\blca\b|tesouro|invest|corretora|previdencia/

/** Categoria sugerida: primeiro o que você já usou para a mesma descrição, depois regras por palavra-chave. */
export function suggestCategory(data: AppData, description: string, kind: CategoryKind): string {
  const n = normalize(description)
  const cats = data.categories.filter((c) => c.kind === kind && !c.archived)
  const valid = new Set(cats.map((c) => c.id))
  const history: Array<{ d: string; c: string }> = []
  for (const t of data.transactions) if ((kind === 'income') === (t.type === 'income')) history.push({ d: t.description, c: t.categoryId })
  if (kind === 'expense') for (const e of data.cardEntries) history.push({ d: e.description, c: e.categoryId })
  for (let i = history.length - 1; i >= 0; i--) if (normalize(history[i].d) === n && valid.has(history[i].c)) return history[i].c
  for (const [re, name, k] of RULES) {
    if (k !== kind || !re.test(n)) continue
    const c = cats.find((x) => normalize(x.name) === normalize(name))
    if (c) return c.id
  }
  const fallback = cats.find((c) => normalize(c.name) === (kind === 'income' ? 'outras receitas' : 'outros'))
  return fallback?.id ?? cats[0]?.id ?? ''
}

export function guessPaymentMethod(description: string): PaymentMethod {
  const n = normalize(description)
  if (/\bpix\b/.test(n)) return 'pix'
  if (/deb(ito)? ?aut/.test(n)) return 'auto_debit'
  if (/saque/.test(n)) return 'cash'
  if (/\bted\b|\bdoc\b|transf/.test(n)) return 'transfer'
  if (/boleto|pagto|pagamento de titulo|pag tit|\bconta\b/.test(n)) return 'boleto'
  if (/debito|compra cartao|cartao deb|compra no deb|maestro|electron/.test(n)) return 'debit'
  return 'other'
}

/** Reconhece parcelas no fim da descrição: "Loja X - Parcela 3/10", "LOJA X 03/10". */
export function detectInstallment(desc: string): PreviewRow['installment'] {
  const m = desc.match(/^(.*?)[\s\-–:]*parc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\s*$/i) ?? desc.match(/^(.*?)[\s\-–]+(\d{1,2})\s*\/\s*(\d{1,2})\s*$/)
  if (!m) return undefined
  const current = +m[2]
  const total = +m[3]
  const base = m[1].trim().replace(/[\s\-–:]+$/, '')
  if (!base || total < 2 || total > 48 || current < 1 || current > total) return undefined
  return { current, total, base }
}

/** Em faturas, muitos bancos usam valor positivo para compras: inverte quando a maioria é positiva. */
export function guessCardInversion(raws: RawTx[]): boolean {
  let pos = 0
  let neg = 0
  for (const r of raws) {
    if (CARD_PAYMENT_RECEIVED.test(normalize(r.description))) continue
    if (r.amount > 0) pos++
    else neg++
  }
  return pos > neg
}

function existingImportIds(data: AppData, target: ImportTarget): Set<string> {
  const ids = new Set<string>()
  if (target.kind === 'account') {
    for (const t of data.transactions) if (t.accountId === target.id && t.importId) ids.add(t.importId)
    for (const t of data.transfers) if ((t.fromAccountId === target.id || t.toAccountId === target.id) && t.importId) ids.add(t.importId)
    for (const p of data.invoicePayments) if (p.accountId === target.id && p.importId) ids.add(p.importId)
  } else {
    for (const e of data.cardEntries) if (e.cardId === target.id && e.importId) ids.add(e.importId)
  }
  return ids
}

function guessCardForPayment(data: AppData, amount: Cents, date: ISODate): ID | undefined {
  const active = data.cards.filter((c) => c.status !== 'cancelled')
  let best: { id: ID; score: number } | undefined
  for (const c of active) {
    for (const inv of buildInvoices(c, data.cardEntries, data.invoicePayments, date)) {
      if (inv.total <= 0 || Math.abs(diffDays(inv.dueDate, date)) > 45) continue
      const score = Math.abs(inv.total - amount)
      if (!best || score < best.score) best = { id: c.id, score }
    }
  }
  return best?.id ?? active[0]?.id
}

export function buildPreview(data: AppData, raws: RawTx[], target: ImportTarget, opts: { invert: boolean }): PreviewRow[] {
  const imported = existingImportIds(data, target)
  const accounts = data.accounts.filter((a) => !a.archived && a.id !== target.id)
  return raws.map((raw, i) => {
    const s0: 1 | -1 = raw.amount < 0 ? -1 : 1
    const sign: 1 | -1 = opts.invert ? (s0 === 1 ? -1 : 1) : s0
    const amount = Math.abs(raw.amount)
    const description = prettify(raw.description)
    const n = normalize(raw.description)
    let type: RowType
    let categoryId = ''
    let note: string | undefined
    let installment: PreviewRow['installment']
    let payCardId: ID | undefined
    if (target.kind === 'account') {
      if (sign < 0 && INVOICE_PAYMENT.test(n)) {
        if (data.cards.length) {
          type = 'invoice_payment'
          payCardId = guessCardForPayment(data, amount, raw.date)
          note = 'Pagamento de fatura: não conta como despesa (as compras ficam no cartão).'
        } else {
          type = 'skip'
          note = 'Parece pagamento de fatura. Cadastre o cartão e importe a fatura nele para não contar em dobro.'
        }
      } else if (INVESTMENT.test(n)) {
        type = 'skip'
        note = sign < 0 ? 'Parece aplicação em investimento (não é despesa). Registre em Investimentos.' : 'Parece resgate de investimento (não é receita). Registre em Investimentos.'
      } else if (sign < 0) {
        type = 'expense'
        categoryId = suggestCategory(data, raw.description, 'expense')
      } else {
        type = 'income'
        categoryId = suggestCategory(data, raw.description, 'income')
      }
    } else if (sign < 0) {
      type = 'purchase'
      categoryId = suggestCategory(data, raw.description, 'expense')
      installment = detectInstallment(description)
    } else if (CARD_PAYMENT_RECEIVED.test(n)) {
      type = 'skip'
      note = 'Pagamento da fatura: registre pela conta que pagou (não é estorno).'
    } else {
      type = 'refund'
      categoryId = suggestCategory(data, raw.description, 'expense')
    }
    const importId = installment ? `inst:${normalize(installment.base)}:${installment.total}:${amount}` : `imp:${raw.id}`
    let status: PreviewRow['status'] = imported.has(importId) ? 'imported' : 'new'
    if (status === 'new') {
      const dup =
        target.kind === 'account'
          ? data.transactions.some(
              (t) => t.accountId === target.id && !t.importId && t.amount === amount && (t.type === 'income') === (sign > 0) && Math.abs(diffDays(t.date, raw.date)) <= 2,
            )
          : data.cardEntries.some(
              (e) => e.cardId === target.id && !e.importId && (e.amount === amount || (e.installments > 1 && Math.round(e.amount / e.installments) === amount)) && Math.abs(diffDays(e.date, raw.date)) <= 3,
            )
      if (dup) status = 'maybe_duplicate'
    }
    if (status === 'imported') note = 'Já importado antes.'
    else if (status === 'maybe_duplicate') note = 'Parece já ter sido lançado à mão (mesmo valor e data próxima).'
    return {
      key: `${i}:${raw.id}`,
      importId,
      date: raw.date,
      description,
      amount,
      sign,
      type,
      categoryId,
      selected: status === 'new' && type !== 'skip',
      status,
      note,
      installment,
      payCardId,
      transferAccountId: accounts[0]?.id,
    }
  })
}

function matchInvoiceKey(data: AppData, cardId: ID, date: ISODate, amount: Cents): MonthKey {
  const card = data.cards.find((c) => c.id === cardId)!
  const invoices = buildInvoices(card, data.cardEntries, data.invoicePayments, date).filter((i) => Math.abs(diffDays(i.dueDate, date)) <= 40)
  const sorted = [...invoices].sort((a, b) => {
    const pa = a.pending > 0 ? 0 : 1
    const pb = b.pending > 0 ? 0 : 1
    return pa - pb || Math.abs(a.pending - amount) - Math.abs(b.pending - amount) || Math.abs(diffDays(a.dueDate, date)) - Math.abs(diffDays(b.dueDate, date))
  })
  return sorted[0]?.key ?? invoiceKeyForDate(card, date)
}

export interface ImportResult {
  transactions: Transaction[]
  cardEntries: CardEntry[]
  invoicePayments: InvoicePayment[]
  transfers: Transfer[]
  count: number
}

/** Cria as entidades a partir das linhas marcadas. `invoiceKey`: fatura de destino (importação de cartão). */
export function commitImport(
  data: AppData,
  rows: PreviewRow[],
  target: ImportTarget,
  opts: { invoiceKey?: MonthKey; createInstallments: boolean },
): ImportResult {
  const out: ImportResult = { transactions: [], cardEntries: [], invoicePayments: [], transfers: [], count: 0 }
  const tags = ['importado']
  for (const r of rows) {
    if (!r.selected || r.type === 'skip' || r.status === 'imported') continue
    const createdAt = nowStamp()
    if (target.kind === 'account') {
      if (r.type === 'expense' || r.type === 'income') {
        out.transactions.push({
          id: uid(),
          type: r.type,
          description: r.description,
          amount: r.amount,
          date: r.date,
          categoryId: r.categoryId,
          accountId: target.id,
          paymentMethod: guessPaymentMethod(r.description),
          status: 'paid',
          tags,
          attachments: [],
          importId: r.importId,
          createdAt,
        })
      } else if (r.type === 'invoice_payment' && r.payCardId) {
        out.invoicePayments.push({
          id: uid(),
          cardId: r.payCardId,
          invoiceKey: matchInvoiceKey(data, r.payCardId, r.date, r.amount),
          amount: r.amount,
          date: r.date,
          accountId: target.id,
          notes: `Importado: ${r.description}`,
          importId: r.importId,
          createdAt,
        })
      } else if ((r.type === 'transfer_out' || r.type === 'transfer_in') && r.transferAccountId && r.transferAccountId !== target.id) {
        out.transfers.push({
          id: uid(),
          fromAccountId: r.type === 'transfer_out' ? target.id : r.transferAccountId,
          toAccountId: r.type === 'transfer_out' ? r.transferAccountId : target.id,
          amount: r.amount,
          date: r.date,
          description: r.description,
          importId: r.importId,
          createdAt,
        })
      } else continue
    } else {
      if (r.type !== 'purchase' && r.type !== 'refund') continue
      if (r.type === 'purchase' && r.installment && opts.createInstallments) {
        // Cria só as parcelas a partir desta (as anteriores ficaram em faturas que não estão no Antiliso).
        const { current, total, base } = r.installment
        const remaining = total - current + 1
        const card = data.cards.find((c) => c.id === target.id)!
        out.cardEntries.push({
          id: uid(),
          cardId: target.id,
          type: 'purchase',
          description: remaining === total ? base : `${base} (parcelas ${current} a ${total} de ${total})`,
          amount: r.amount * remaining,
          date: r.date,
          categoryId: r.categoryId,
          installments: remaining,
          invoiceOverride: opts.invoiceKey ?? invoiceKeyForDate(card, r.date),
          tags,
          importId: r.importId,
          createdAt,
        })
      } else {
        out.cardEntries.push({
          id: uid(),
          cardId: target.id,
          type: r.type,
          description: r.description,
          amount: r.amount,
          date: r.date,
          categoryId: r.categoryId,
          installments: 1,
          invoiceOverride: opts.invoiceKey,
          tags,
          importId: r.importId,
          createdAt,
        })
      }
    }
    out.count++
  }
  return out
}

/** Fatura mais provável de um arquivo de cartão: a do lançamento mais recente (sem contar parcelas antigas). */
export function guessInvoiceKey(data: AppData, cardId: ID, rows: PreviewRow[]): MonthKey | undefined {
  const card = data.cards.find((c) => c.id === cardId)
  if (!card) return undefined
  const dates = rows.filter((r) => r.type !== 'skip' && !r.installment).map((r) => r.date)
  const all = dates.length ? dates : rows.map((r) => r.date)
  if (!all.length) return undefined
  const latest = all.reduce((a, b) => (a > b ? a : b))
  return invoiceKeyForDate(card, latest)
}

import { daysInMonth, type ISODate } from './dates'
import { parseMoney, type Cents } from './money'
import { normalize } from './utils'

/**
 * LEITURA DE EXTRATOS BANCÁRIOS
 * Suporta OFX (1.x SGML e 2.x XML — padrão exportado pelos bancos brasileiros) e CSV
 * (separador ; , ou tab, datas dd/mm/aaaa ou aaaa-mm-dd, valores "1.234,56", "-45.90", "45,90 D").
 * Tudo é processado no navegador; o arquivo não sai do computador.
 */

export interface RawTx {
  /** Identificador do lançamento (FITID do OFX, coluna "Identificador" do CSV ou um hash estável). */
  id: string
  date: ISODate
  /** Valor com o sinal que veio no arquivo, em centavos. */
  amount: Cents
  description: string
}

export interface CsvMapping {
  date: number
  description: number
  amount: number
  credit: number
  debit: number
  id: number
}

export interface ParsedStatement {
  format: 'ofx' | 'csv'
  kind: 'bank' | 'card' | 'unknown'
  institution?: string
  balance?: { amount: Cents; date: ISODate }
  transactions: RawTx[]
  csv?: { headers: string[]; rows: string[][]; mapping: CsvMapping; hasHeader: boolean }
  warnings: string[]
}

/** Decodifica o arquivo: UTF-8 quando válido, senão Windows-1252 (comum em OFX de bancos brasileiros). */
export function decodeFile(buf: ArrayBuffer): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    text = new TextDecoder('windows-1252').decode(buf)
  }
  return text.replace(/^﻿/, '')
}

function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** Garante ids únicos e estáveis (linhas idênticas no mesmo arquivo recebem sufixo). */
function assignIds(list: Array<Omit<RawTx, 'id'> & { id?: string }>): RawTx[] {
  const seen = new Map<string, number>()
  return list.map((t) => {
    const base = t.id?.trim() || `h${hash(`${t.date}|${t.amount}|${normalize(t.description)}`)}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { ...t, id: n ? `${base}#${n}` : base }
  })
}

function validDate(y: number, m: number, d: number): ISODate | null {
  if (!(y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m))) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseDateCell(raw: string): ISODate | null {
  const s = (raw ?? '').trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return validDate(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return validDate(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/)
  if (m) {
    let y = +m[3]
    if (y < 100) y += 2000
    return validDate(y, +m[2], +m[1])
  }
  return null
}

/** Valor de uma célula: aceita "(45,90)", "45,90 D", "R$ -1.234,56", "-45.90". */
export function parseAmountCell(raw: string): Cents | null {
  let s = (raw ?? '').trim().replace(/−/g, '-')
  if (!s) return null
  let sign = 1
  if (/^\(.*\)$/.test(s)) {
    sign = -1
    s = s.slice(1, -1)
  }
  const dc = s.match(/\s*\b([DC])\s*$/i)
  if (dc && /\d/.test(s.slice(0, dc.index))) {
    s = s.slice(0, dc.index)
    if (dc[1].toUpperCase() === 'D') sign = -sign
  }
  const v = parseMoney(s)
  return v === null ? null : v * sign
}

// ---------------------------------------------------------------------------
// OFX
// ---------------------------------------------------------------------------

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&(apos|#39);/gi, "'")

function ofxValue(block: string, tag: string): string | undefined {
  const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'))
  const v = m ? decodeEntities(m[1]).trim() : ''
  return v || undefined
}

/** Valor OFX em centavos, sem arredondamento de ponto flutuante. */
function ofxAmount(v?: string): Cents | null {
  if (!v) return null
  const s = v.trim().replace(',', '.')
  if (!/^[-+]?\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null
  const neg = s.startsWith('-')
  const [i, f = ''] = s.replace(/^[-+]/, '').split('.')
  let cents = parseInt(i || '0', 10) * 100 + parseInt((f + '00').slice(0, 2), 10)
  if (f.length > 2 && parseInt(f[2], 10) >= 5) cents += 1
  return neg ? -cents : cents
}

export function looksLikeOFX(text: string): boolean {
  return /<OFX>|OFXHEADER|<STMTTRN>/i.test(text.slice(0, 4000)) || /<STMTTRN>/i.test(text)
}

export function parseOFX(text: string): ParsedStatement {
  const warnings: string[] = []
  const kind = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(text) ? 'card' : /<BANKMSGSRSV1>|<STMTRS>/i.test(text) ? 'bank' : 'unknown'
  const blocks = text
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((b) => b.split(/<\/STMTTRN>/i)[0])
  const list: Array<Omit<RawTx, 'id'> & { id?: string }> = []
  let skipped = 0
  for (const b of blocks) {
    const date = parseDateCell(ofxValue(b, 'DTPOSTED') ?? ofxValue(b, 'DTUSER') ?? '')
    const amount = ofxAmount(ofxValue(b, 'TRNAMT'))
    const name = ofxValue(b, 'NAME') ?? ''
    const memo = ofxValue(b, 'MEMO') ?? ''
    let description = memo || name
    if (name && memo && normalize(name) !== normalize(memo)) {
      if (normalize(memo).includes(normalize(name))) description = memo
      else if (normalize(name).includes(normalize(memo))) description = name
      else description = `${name} - ${memo}`
    }
    if (!date || amount === null || amount === 0) {
      skipped++
      continue
    }
    list.push({ id: ofxValue(b, 'FITID'), date, amount, description: description || 'Lançamento' })
  }
  if (skipped) warnings.push(`${skipped} linha(s) sem data ou valor foram ignoradas.`)
  let balance: ParsedStatement['balance']
  const ledger = text.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i)?.[1]
  if (ledger) {
    const amount = ofxAmount(ofxValue(ledger, 'BALAMT'))
    const date = parseDateCell(ofxValue(ledger, 'DTASOF') ?? '')
    if (amount !== null && date) balance = { amount, date }
  }
  return {
    format: 'ofx',
    kind,
    institution: ofxValue(text, 'ORG') ?? ofxValue(text, 'BANKID'),
    balance,
    transactions: assignIds(list),
    warnings,
  }
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/**
 * Separador mais provável. Olha várias linhas (não só a primeira), porque muitos bancos
 * põem antes da tabela linhas de título, conta ou período sem separador nenhum.
 * Vence o separador que aparece com a mesma contagem no maior número de linhas.
 */
function detectDelimiter(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(0, 30)
  const count = (line: string, ch: string) => {
    let n = 0
    let q = false
    for (const c of line) {
      if (c === '"') q = !q
      else if (c === ch && !q) n++
    }
    return n
  }
  let best = ';'
  let bestScore = 0
  for (const d of [';', ',', '\t', '|']) {
    const freq = new Map<number, number>()
    for (const l of lines) {
      const n = count(l, d)
      if (n > 0) freq.set(n, (freq.get(n) ?? 0) + 1)
    }
    let score = 0
    for (const [n, f] of freq) score = Math.max(score, f * 1000 + n)
    if (score > bestScore) {
      bestScore = score
      best = d
    }
  }
  return best
}

export function parseCSVText(text: string): { rows: string[][]; delimiter: string } {
  const delimiter = detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else q = false
      } else cell += c
    } else if (c === '"') q = true
    else if (c === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell.trim())
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell.trim())
  if (row.some((x) => x !== '')) rows.push(row)
  return { rows, delimiter }
}

const SYN: Record<keyof CsvMapping, string[]> = {
  date: ['data', 'date', 'dt', 'data lancamento', 'data de lancamento', 'data da compra', 'data movimento', 'data transacao', 'data mov', 'dia', 'release date', 'transaction date', 'data da transacao', 'data de liberacao'],
  description: ['descricao', 'historico', 'lancamento', 'title', 'titulo', 'estabelecimento', 'memo', 'detalhe', 'detalhes', 'nome', 'name', 'transacao', 'movimentacao', 'descricao do lancamento', 'description', 'transaction type', 'tipo de transacao'],
  amount: ['valor', 'amount', 'valor (r$)', 'valor r$', 'valor em r$', 'quantia', 'montante', 'valor da transacao', 'transaction net amount', 'net amount', 'valor liquido', 'value'],
  credit: ['credito', 'creditos', 'entrada', 'entradas', 'valor credito', 'credito (r$)'],
  debit: ['debito', 'debitos', 'saida', 'saidas', 'valor debito', 'debito (r$)'],
  id: ['identificador', 'id', 'fitid', 'documento', 'n documento', 'numero documento', 'n do documento', 'codigo', 'reference id', 'id da operacao'],
}

function matchHeader(h: string, list: string[]): number {
  const n = normalize(h).replace(/[_]/g, ' ')
  if (list.includes(n)) return 2
  if (list.some((s) => n.startsWith(s))) return 1
  return 0
}

const EMPTY_MAPPING: CsvMapping = { date: -1, description: -1, amount: -1, credit: -1, debit: -1, id: -1 }

/** Colunas reconhecidas pelos nomes de uma linha de cabeçalho. */
function mapHeader(header: string[]): { mapping: CsvMapping; hits: number } {
  const mapping = { ...EMPTY_MAPPING }
  let hits = 0
  for (const key of Object.keys(SYN) as Array<keyof CsvMapping>) {
    let best = -1
    let bestScore = 0
    header.forEach((h, i) => {
      if (Object.values(mapping).includes(i)) return
      const s = matchHeader(h, SYN[key])
      if (s > bestScore) {
        bestScore = s
        best = i
      }
    })
    if (best >= 0) {
      mapping[key] = best
      hits++
    }
  }
  return { mapping, hits }
}

const isUsableHeader = (header: string[], m: { mapping: CsvMapping; hits: number }) =>
  m.hits >= 2 && m.mapping.date >= 0 && (m.mapping.amount >= 0 || m.mapping.credit >= 0 || m.mapping.debit >= 0) && !parseDateCell(header[m.mapping.date] ?? '')

/**
 * Linha do cabeçalho da tabela. Muitos bancos põem antes dela linhas com nome do banco,
 * agência, período ou um resumo de saldos; procura nas primeiras linhas a que melhor
 * parece um cabeçalho. Retorna -1 quando não há cabeçalho reconhecível.
 */
export function findHeaderRow(rows: string[][]): number {
  let bestRow = -1
  let bestHits = 0
  rows.slice(0, 25).forEach((r, i) => {
    const m = mapHeader(r)
    if (isUsableHeader(r, m) && m.hits > bestHits) {
      bestHits = m.hits
      bestRow = i
    }
  })
  return bestRow
}

/** Valor com cara de dinheiro (e não de número de documento ou identificador). */
function amountLikeness(v: string): number {
  const s = v.trim()
  if (!/\d/.test(s) || /[a-z]{3,}/i.test(s) || parseAmountCell(s) === null) return 0
  if (/^\d{6,}$/.test(s)) return 0 // só dígitos e comprido: identificador
  if (/[.,]\d{1,2}(\s*[DC])?\)?$/i.test(s) || /^[(+−-]|R\$/.test(s)) return 1
  return 0.5
}

/** Descobre as colunas pelo cabeçalho; sem cabeçalho, pelo conteúdo. */
export function detectMapping(rows: string[][]): { mapping: CsvMapping; hasHeader: boolean } {
  const empty = EMPTY_MAPPING
  const header = rows[0] ?? []
  const fromHeader = mapHeader(header)
  const { mapping, hits } = fromHeader
  const hasHeader = hits >= 2 && !parseDateCell(header[mapping.date] ?? '')
  if (isUsableHeader(header, fromHeader)) return { mapping, hasHeader }

  // Sem cabeçalho reconhecível: deduz pelo conteúdo das primeiras linhas.
  const sample = rows.slice(0, 40)
  const cols = Math.max(...sample.map((r) => r.length))
  const score = (fn: (v: string) => boolean, i: number) => sample.filter((r) => r[i] && fn(r[i])).length / sample.length
  const m = { ...empty }
  let bestDate = 0
  let bestAmount = 0
  for (let i = 0; i < cols; i++) {
    const d = score((v) => !!parseDateCell(v), i)
    if (d > bestDate) {
      bestDate = d
      m.date = i
    }
  }
  for (let i = 0; i < cols; i++) {
    if (i === m.date) continue
    const a = sample.reduce((s, r) => s + (r[i] ? amountLikeness(r[i]) : 0), 0) / sample.length
    if (a > bestAmount) {
      bestAmount = a
      m.amount = i
    }
  }
  let longest = 0
  for (let i = 0; i < cols; i++) {
    if (i === m.date || i === m.amount) continue
    // Descrição tem letras; colunas só com números (documento, identificador) não contam.
    const avg = sample.reduce((s, r) => s + (r[i] && /\p{L}/u.test(r[i]) ? r[i].length : 0), 0) / sample.length
    if (avg > longest) {
      longest = avg
      m.description = i
    }
  }
  return { mapping: m, hasHeader: hits >= 2 }
}

export function csvToRaw(rows: string[][], mapping: CsvMapping, hasHeader: boolean): { transactions: RawTx[]; skipped: number } {
  const list: Array<Omit<RawTx, 'id'> & { id?: string }> = []
  let skipped = 0
  for (const r of rows.slice(hasHeader ? 1 : 0)) {
    const date = parseDateCell(r[mapping.date] ?? '')
    let amount: Cents | null = null
    if (mapping.amount >= 0) amount = parseAmountCell(r[mapping.amount] ?? '')
    if ((amount === null || amount === 0) && (mapping.credit >= 0 || mapping.debit >= 0)) {
      const c = mapping.credit >= 0 ? parseAmountCell(r[mapping.credit] ?? '') : null
      const d = mapping.debit >= 0 ? parseAmountCell(r[mapping.debit] ?? '') : null
      if (c) amount = Math.abs(c)
      else if (d) amount = -Math.abs(d)
    }
    const description = (mapping.description >= 0 ? r[mapping.description] : '') || 'Lançamento'
    // Linhas de saldo ("Saldo anterior", "SALDO DO DIA"...) não são lançamentos.
    if (!date || amount === null || amount === 0 || /^s\s*a\s*l\s*d\s*o\b/i.test(normalize(description))) {
      skipped++
      continue
    }
    list.push({ id: mapping.id >= 0 ? r[mapping.id] : undefined, date, amount, description })
  }
  return { transactions: assignIds(list), skipped }
}

export function parseCSV(text: string): ParsedStatement {
  const parsedRows = parseCSVText(text).rows
  // Descarta o que vem antes do cabeçalho (título, agência, período, resumo de saldos).
  const headerRow = findHeaderRow(parsedRows)
  const rows = headerRow > 0 ? parsedRows.slice(headerRow) : parsedRows
  const { mapping, hasHeader } = detectMapping(rows)
  const { transactions, skipped } = csvToRaw(rows, mapping, hasHeader)
  const warnings: string[] = []
  if (skipped) warnings.push(`${skipped} linha(s) sem data ou valor reconhecível foram ignoradas.`)
  const headers = hasHeader ? rows[0] : (rows[0] ?? []).map((_, i) => `Coluna ${i + 1}`)
  return { format: 'csv', kind: 'unknown', transactions, csv: { headers, rows, mapping, hasHeader }, warnings }
}

/** Lê um arquivo de extrato (OFX ou CSV). */
export function parseStatement(text: string): ParsedStatement {
  return looksLikeOFX(text) ? parseOFX(text) : parseCSV(text)
}

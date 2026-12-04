import { strToU8, zipSync } from 'fflate'
import { formatDate, isISODate } from './dates'
import { formatMoney, formatPercent } from './money'

/**
 * Exportação de relatórios: CSV (padrão brasileiro, ; e vírgula decimal),
 * Excel (.xlsx gerado localmente, com formato de moeda) e PDF (jsPDF, carregado sob demanda).
 * Nada sai do navegador.
 */

export type ColumnType = 'text' | 'money' | 'date' | 'number' | 'percent'
export type Cell = string | number | null | undefined

export interface ExportTable {
  name: string
  columns: Array<{ header: string; type?: ColumnType; width?: number }>
  rows: Cell[][]
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function slugDate(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function csvValue(v: Cell, type: ColumnType = 'text'): string {
  if (v === null || v === undefined) return ''
  let s: string
  if (type === 'money' && typeof v === 'number') {
    const neg = v < 0
    const abs = Math.abs(v)
    s = `${neg ? '-' : ''}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, '0')}`
  } else if (type === 'percent' && typeof v === 'number') s = (v * 100).toFixed(2).replace('.', ',')
  else if (type === 'date' && typeof v === 'string' && isISODate(v)) s = formatDate(v)
  else if (type === 'number' && typeof v === 'number') s = String(v).replace('.', ',')
  else s = String(v)
  // Texto começando com = + - @ vira fórmula no Excel (ex.: descrição de PIX importada de extrato).
  if (type === 'text' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(t: ExportTable): string {
  const lines = [t.columns.map((c) => csvValue(c.header)).join(';')]
  for (const r of t.rows) lines.push(t.columns.map((c, i) => csvValue(r[i], c.type)).join(';'))
  return '﻿' + lines.join('\r\n')
}

export function exportCSV(filename: string, t: ExportTable) {
  downloadBlob(filename, new Blob([toCSV(t)], { type: 'text/csv;charset=utf-8' }))
}

// ---------------------------------------------------------------------------
// XLSX (SpreadsheetML mínimo, sem dependências pesadas)
// ---------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

function colLetter(i: number): string {
  let s = ''
  let n = i + 1
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function sheetName(name: string, used: Set<string>): string {
  let base = name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31).trim() || 'Planilha'
  let n = 2
  let candidate = base
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`
    candidate = base.slice(0, 31 - suffix.length) + suffix
  }
  used.add(candidate.toLowerCase())
  base = candidate
  return base
}

function sheetXml(t: ExportTable): string {
  const rows: string[] = []
  const head = t.columns.map((c, i) => `<c r="${colLetter(i)}1" t="inlineStr" s="1"><is><t>${esc(c.header)}</t></is></c>`).join('')
  rows.push(`<row r="1">${head}</row>`)
  t.rows.forEach((r, ri) => {
    const rn = ri + 2
    const cells = t.columns
      .map((c, ci) => {
        const v = r[ci]
        const ref = `${colLetter(ci)}${rn}`
        if (v === null || v === undefined || v === '') return ''
        if (c.type === 'money' && typeof v === 'number') return `<c r="${ref}" s="2"><v>${(v / 100).toFixed(2)}</v></c>`
        if (c.type === 'percent' && typeof v === 'number') return `<c r="${ref}" s="3"><v>${v}</v></c>`
        if (c.type === 'number' && typeof v === 'number') return `<c r="${ref}" s="4"><v>${v}</v></c>`
        const text = c.type === 'date' && typeof v === 'string' && isISODate(v) ? formatDate(v) : String(v)
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`
      })
      .join('')
    rows.push(`<row r="${rn}">${cells}</row>`)
  })
  const cols = t.columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? (c.type === 'money' ? 16 : c.type === 'date' ? 12 : 28)}" customWidth="1"/>`)
    .join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

export function buildXLSX(tables: ExportTable[]): Uint8Array {
  const used = new Set<string>()
  const names = tables.map((t) => sheetName(t.name, used))
  const files: Record<string, Uint8Array> = {}
  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`,
  )
  files['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )
  files['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
  )
  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  )
  files['xl/styles.xml'] = strToU8(STYLES)
  tables.forEach((t, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(t))))
  return zipSync(files, { level: 6 })
}

export function exportXLSX(filename: string, tables: ExportTable[]) {
  const bytes = buildXLSX(tables)
  downloadBlob(filename, new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

function pdfValue(v: Cell, type: ColumnType = 'text'): string {
  if (v === null || v === undefined) return ''
  if (type === 'money' && typeof v === 'number') return formatMoney(v)
  if (type === 'percent' && typeof v === 'number') return formatPercent(v, 1)
  if (type === 'date' && typeof v === 'string' && isISODate(v)) return formatDate(v)
  return String(v).replace(/[→−]/g, (c) => (c === '→' ? '>' : '-'))
}

export async function exportPDF(filename: string, title: string, subtitle: string, tables: ExportTable[], primary = '#2f6bff') {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const wide = tables.some((t) => t.columns.length > 6)
  const doc = new jsPDF({ orientation: wide ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const hex = primary.replace('#', '')
  const rgb: [number, number, number] = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(15, 18, 24)
  doc.text(title, 40, 50)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(105, 112, 125)
  doc.text(subtitle, 40, 68)
  let y = 92
  for (const t of tables) {
    if (y > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage()
      y = 50
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(15, 18, 24)
    doc.text(t.name, 40, y)
    autoTable(doc, {
      startY: y + 8,
      head: [t.columns.map((c) => c.header)],
      body: t.rows.map((r) => t.columns.map((c, i) => pdfValue(r[i], c.type))),
      styles: { fontSize: 8.5, cellPadding: 4, textColor: [30, 34, 42], lineColor: [228, 231, 236], lineWidth: 0.4 },
      headStyles: { fillColor: rgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 247, 249] },
      columnStyles: Object.fromEntries(t.columns.map((c, i) => [i, { halign: c.type === 'money' || c.type === 'percent' || c.type === 'number' ? 'right' : 'left' }])),
      margin: { left: 40, right: 40 },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 30
  }
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(140, 146, 158)
    doc.text(`Antiliso · gerado em ${formatDate(slugDate())} · página ${i} de ${pages}`, 40, doc.internal.pageSize.getHeight() - 24)
  }
  doc.save(filename)
}

import { describe, expect, it } from 'vitest'
import { decodeFile, parseAmountCell, parseDateCell, parseStatement } from '@/lib/statement'
import { createEmptyData } from './defaults'
import { buildPreview, commitImport, detectInstallment, guessCardInversion, guessInvoiceKey, prettify } from './importer'
import { buildInvoices } from './invoices'
import { accountBalances, expenseRecords } from './ledger'
import { parseAppData, type AppData } from './model'

const stamp = '2026-01-01T00:00:00.000Z'

const OFX_BANK = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><FI><ORG>Banco Teste<FID>999</FI></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0999<ACCTID>12345</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261101<DTEND>20261130
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105120000[-3:BRT]<TRNAMT>-45.90<FITID>A1<MEMO>COMPRA NO DEBITO - PADARIA PAO QUENTE</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>5200.00<FITID>A2<MEMO>SALARIO EMPRESA X &amp; CIA</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261110<TRNAMT>-1234.56<FITID>A3<MEMO>PAGAMENTO DE FATURA CARTAO</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261112<TRNAMT>-1000.00<FITID>A4<MEMO>APLICACAO CDB</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>2919.54<DTASOF>20261130</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`

const CSV_CARD = `date,title,amount
2026-11-02,Padaria Pão Quente,12.50
2026-11-03,Loja X - Parcela 3/10,100.00
2026-11-04,Uber *Viagem,23.10
2026-11-05,Pagamento recebido,-500.00
2026-11-06,Estorno Loja Y,-30.00`

const CSV_ACCOUNT = `Data;Descrição;Valor;Identificador
05/11/2026;Compra no débito - Mercado Bom;-1.234,56;id-1
05/11/2026;Transferência recebida;"5.200,00";id-2
06/11/2026;Tarifa pacote;19,90 D;id-3`

function base(): AppData {
  const d = createEmptyData()
  d.accounts.push({ id: 'a1', name: 'Conta', institution: '', type: 'checking', initialBalance: 0, color: '#2F6BFF', includeInTotal: true, archived: false, createdAt: stamp })
  d.cards.push(parseAppData({ cards: [{ id: 'c1', name: 'Cartão', limit: 500000, closingDay: 3, dueDay: 10, createdAt: stamp }] }).cards[0])
  return d
}

describe('leitura de extratos', () => {
  it('lê OFX (SGML) de conta com saldo', () => {
    const s = parseStatement(OFX_BANK)
    expect(s.format).toBe('ofx')
    expect(s.kind).toBe('bank')
    expect(s.institution).toBe('Banco Teste')
    expect(s.transactions.map((t) => [t.date, t.amount, t.id])).toEqual([
      ['2026-11-05', -4590, 'A1'],
      ['2026-11-05', 520000, 'A2'],
      ['2026-11-10', -123456, 'A3'],
      ['2026-11-12', -100000, 'A4'],
    ])
    expect(s.transactions[1].description).toBe('SALARIO EMPRESA X & CIA')
    expect(s.balance).toEqual({ amount: 291954, date: '2026-11-30' })
  })

  it('lê CSV com ; vírgula decimal, aspas e sufixo D', () => {
    const s = parseStatement(CSV_ACCOUNT)
    expect(s.format).toBe('csv')
    expect(s.transactions.map((t) => [t.date, t.amount, t.id])).toEqual([
      ['2026-11-05', -123456, 'id-1'],
      ['2026-11-05', 520000, 'id-2'],
      ['2026-11-06', -1990, 'id-3'],
    ])
  })

  it('acha o cabeçalho depois das linhas de título e conta (Inter)', () => {
    const csv = [
      'Extrato Conta Corrente',
      'Conta ;12345678',
      'Período ;01/11/2026 a 30/11/2026',
      'Saldo ;1.234,56',
      '',
      'Data Lançamento;Descrição;Valor;Saldo',
      '01/11/2026;Pix enviado: Fulano;-50,00;1.184,56',
      '03/11/2026;Pix recebido: Empresa;2.000,00;3.184,56',
    ].join('\r\n')
    const s = parseStatement(csv)
    expect(s.transactions.map((t) => [t.date, t.amount])).toEqual([
      ['2026-11-01', -5000],
      ['2026-11-03', 200000],
    ])
    expect(s.csv?.headers[0]).toBe('Data Lançamento')
  })

  it('crédito e débito em colunas separadas, ignorando linha de saldo (Bradesco)', () => {
    const csv = [
      'Extrato de: Agência: 1234 Conta: 56789-0',
      'Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)',
      '01/11/2026;SALDO ANTERIOR;;;;1.000,00',
      '02/11/2026;PIX RECEBIDO;123456;500,00;;1.500,00',
      '03/11/2026;COMPRA CARTAO;654321;;120,00;1.380,00',
      '03/11/2026;SALDO DO DIA;;;;1.380,00',
    ].join('\n')
    const s = parseStatement(csv)
    expect(s.transactions.map((t) => [t.date, t.amount, t.description])).toEqual([
      ['2026-11-02', 50000, 'PIX RECEBIDO'],
      ['2026-11-03', -12000, 'COMPRA CARTAO'],
    ])
  })

  it('pula o resumo de saldos do topo e não confunde identificador com valor (Mercado Pago)', () => {
    const csv = [
      'INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE',
      '100,00;2.500,00;-600,00;2.000,00',
      '',
      'RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE',
      '01-11-2026;Transferência Pix recebida;123456789012;2.500,00;2.600,00',
      '02-11-2026;Pagamento com QR Pix Padaria;123456789013;-600,00;2.000,00',
    ].join('\n')
    const s = parseStatement(csv)
    expect(s.transactions.map((t) => [t.date, t.amount, t.id])).toEqual([
      ['2026-11-01', 250000, '123456789012'],
      ['2026-11-02', -60000, '123456789013'],
    ])
  })

  it('CSV da conta Nubank (vírgula e ponto decimal)', () => {
    const csv = ['Data,Valor,Identificador,Descrição', '01/11/2026,-45.90,abc-1,Compra no débito - Padaria', '02/11/2026,5000.00,abc-2,Transferência recebida pelo Pix - EMPRESA'].join('\n')
    const s = parseStatement(csv)
    expect(s.transactions.map((t) => [t.date, t.amount, t.id])).toEqual([
      ['2026-11-01', -4590, 'abc-1'],
      ['2026-11-02', 500000, 'abc-2'],
    ])
  })

  it('sem cabeçalho: escolhe a coluna de valor, não a de número do documento', () => {
    const csv = ['01/11/2026;123456789;Mercado Bom;-45,90', '02/11/2026;123456790;Salário;5.000,00'].join('\n')
    const s = parseStatement(csv)
    expect(s.transactions.map((t) => [t.date, t.amount, t.description])).toEqual([
      ['2026-11-01', -4590, 'Mercado Bom'],
      ['2026-11-02', 500000, 'Salário'],
    ])
  })

  it('células de data e valor', () => {
    expect(parseDateCell('05/11/26')).toBe('2026-11-05')
    expect(parseDateCell('2026-02-30')).toBeNull()
    expect(parseAmountCell('(45,90)')).toBe(-4590)
    expect(parseAmountCell('45,90 C')).toBe(4590)
    expect(parseAmountCell('R$ -1.234,56')).toBe(-123456)
  })

  it('decodifica arquivo em Windows-1252', () => {
    const bytes = new Uint8Array([0x50, 0x61, 0x64, 0x61, 0x72, 0x69, 0x61, 0x20, 0x50, 0xe3, 0x6f]) // "Padaria Pão" em latin1
    expect(decodeFile(bytes.buffer)).toBe('Padaria Pão')
  })
})

describe('importação para conta', () => {
  it('classifica despesa, receita, pagamento de fatura e aplicação', () => {
    const d = base()
    const rows = buildPreview(d, parseStatement(OFX_BANK).transactions, { kind: 'account', id: 'a1' }, { invert: false })
    expect(rows.map((r) => r.type)).toEqual(['expense', 'income', 'invoice_payment', 'skip'])
    const cat = (id: string) => d.categories.find((c) => c.id === id)?.name
    expect(cat(rows[0].categoryId)).toBe('Alimentação')
    expect(cat(rows[1].categoryId)).toBe('Salário')
    expect(rows[2].payCardId).toBe('c1')
    expect(rows[1].description).toBe('Salario Empresa X & Cia')
  })

  it('pagamento de fatura importado não vira despesa e o reimporte não duplica', () => {
    const d = base()
    const target = { kind: 'account' as const, id: 'a1' }
    const raws = parseStatement(OFX_BANK).transactions
    const res = commitImport(d, buildPreview(d, raws, target, { invert: false }), target, { createInstallments: true })
    expect(res.transactions).toHaveLength(2)
    expect(res.invoicePayments).toHaveLength(1)
    d.transactions.push(...res.transactions)
    d.invoicePayments.push(...res.invoicePayments)
    expect(expenseRecords(d).reduce((s, r) => s + r.amount, 0)).toBe(4590)
    expect(accountBalances(d, '2026-11-30').get('a1')).toBe(-4590 + 520000 - 123456)
    const again = buildPreview(d, raws, target, { invert: false })
    expect(again.filter((r) => r.status === 'imported')).toHaveLength(3)
    expect(commitImport(d, again, target, { createInstallments: true }).count).toBe(0)
  })

  it('avisa possível duplicado de lançamento feito à mão', () => {
    const d = base()
    d.transactions.push({ id: 't', type: 'expense', description: 'Padaria', amount: 4590, date: '2026-11-04', categoryId: d.categories[0].id, accountId: 'a1', paymentMethod: 'debit', status: 'paid', tags: [], attachments: [], createdAt: stamp })
    const rows = buildPreview(d, parseStatement(OFX_BANK).transactions, { kind: 'account', id: 'a1' }, { invert: false })
    expect(rows[0].status).toBe('maybe_duplicate')
    expect(rows[0].selected).toBe(false)
  })
})

describe('importação de fatura de cartão', () => {
  it('detecta sinal invertido, parcelas, estorno e pagamento', () => {
    const d = base()
    const raws = parseStatement(CSV_CARD).transactions
    const invert = guessCardInversion(raws)
    expect(invert).toBe(true)
    const rows = buildPreview(d, raws, { kind: 'card', id: 'c1' }, { invert })
    expect(rows.map((r) => r.type)).toEqual(['purchase', 'purchase', 'purchase', 'skip', 'refund'])
    expect(rows[1].installment).toEqual({ current: 3, total: 10, base: 'Loja X' })
    expect(d.categories.find((c) => c.id === rows[2].categoryId)?.name).toBe('Transporte')
  })

  it('cria as parcelas restantes na fatura escolhida e não duplica no mês seguinte', () => {
    const d = base()
    const target = { kind: 'card' as const, id: 'c1' }
    const raws = parseStatement(CSV_CARD).transactions
    const rows = buildPreview(d, raws, target, { invert: true })
    const invoiceKey = guessInvoiceKey(d, 'c1', rows)
    expect(invoiceKey).toBe('2026-12')
    const res = commitImport(d, rows, target, { invoiceKey, createInstallments: true })
    d.cardEntries.push(...res.cardEntries)
    const loja = res.cardEntries.find((e) => e.description.startsWith('Loja X'))!
    expect(loja.installments).toBe(8)
    expect(loja.amount).toBe(80000)
    const invs = buildInvoices(d.cards[0], d.cardEntries, [], '2026-11-20')
    expect(invs.find((i) => i.key === '2026-12')!.total).toBe(1250 + 10000 + 2310 - 3000)
    expect(invs.find((i) => i.key === '2027-07')!.total).toBe(10000)
    const nextMonth = [{ id: 'z', date: '2026-12-03', amount: 10000, description: 'Loja X - Parcela 4/10' }]
    expect(buildPreview(d, nextMonth, target, { invert: true })[0].status).toBe('imported')
  })

  it('utilitários de texto', () => {
    expect(prettify('COMPRA DE IOF NA LOJA')).toBe('Compra de IOF na Loja')
    expect(detectInstallment('LOJA ABC 02/06')).toEqual({ current: 2, total: 6, base: 'LOJA ABC' })
    expect(detectInstallment('Compra 05/11/2026')).toBeUndefined()
  })
})

import { describe, expect, it } from 'vitest'
import { toCSV } from './export'

describe('toCSV', () => {
  it('neutraliza textos que o Excel leria como fórmula', () => {
    const csv = toCSV({
      name: 't',
      columns: [{ header: 'Descrição' }, { header: 'Valor', type: 'money' }],
      rows: [
        ['=HYPERLINK("http://x")', -1050],
        ['@SOMA(A1)', 200],
        ['Mercado', 300],
      ],
    })
    const lines = csv.replace(/^﻿/, '').split('\r\n')
    expect(lines[1]).toBe(`"'=HYPERLINK(""http://x"")";-10,50`)
    expect(lines[2]).toBe(`'@SOMA(A1);2,00`)
    expect(lines[3]).toBe('Mercado;3,00')
  })
})

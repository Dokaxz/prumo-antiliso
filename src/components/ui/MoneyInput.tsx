import { useEffect, useState, type KeyboardEvent } from 'react'
import { CURRENCIES, getActiveCurrency, type Cents } from '@/lib/money'
import { cn } from '@/lib/utils'
import { controlClass, useFieldId } from './Field'

interface MoneyInputProps {
  value: Cents
  onChange: (cents: Cents) => void
  allowNegative?: boolean
  autoFocus?: boolean
  className?: string
  size?: 'md' | 'lg'
  placeholder?: string
  max?: Cents
}

const MAX = 99_999_999_999 // R$ 999.999.999,99

function display(cents: Cents): string {
  const abs = Math.abs(cents)
  const int = Math.trunc(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  return `${new Intl.NumberFormat('pt-BR').format(int)},${frac}`
}

/**
 * Entrada de valor no estilo de app de banco: os dígitos preenchem da direita
 * para a esquerda (digitar 1 2 3 4 → 12,34). Também aceita colar "1.234,56".
 * O valor é sempre mantido em centavos inteiros.
 */
export function MoneyInput({ value, onChange, allowNegative, autoFocus, className, size = 'md', max = MAX }: MoneyInputProps) {
  const f = useFieldId()
  const [negative, setNegative] = useState(value < 0)
  useEffect(() => setNegative(value < 0), [value])
  const symbol = CURRENCIES[getActiveCurrency()].symbol

  function setFromDigits(digits: string, neg = negative) {
    const clean = digits.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13)
    let cents = clean ? parseInt(clean, 10) : 0
    if (cents > max) cents = max
    onChange(neg && allowNegative ? -cents : cents)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (allowNegative && (e.key === '-' || e.key === 'Subtract')) {
      e.preventDefault()
      const n = !negative
      setNegative(n)
      onChange(n ? -Math.abs(value) : Math.abs(value))
    }
  }

  return (
    <div
      className={cn(
        controlClass,
        'flex items-center gap-2 focus-within:border-primary focus-within:shadow-[0_0_0_3px_var(--primary-soft)]',
        size === 'lg' ? 'h-14 px-4' : 'h-10',
        f.invalid ? 'border-bad' : 'border-line',
        className,
      )}
    >
      <span className={cn('select-none font-medium text-fg-3', size === 'lg' ? 'text-lg' : 'text-sm')}>
        {negative && allowNegative ? `−${symbol}` : symbol}
      </span>
      <input
        id={f.id}
        aria-invalid={f.invalid || undefined}
        aria-describedby={f.describedBy}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        value={display(value)}
        onKeyDown={onKeyDown}
        onChange={(e) => setFromDigits(e.target.value)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text')
          if (/[.,]\d{1,2}\s*$/.test(text)) {
            e.preventDefault()
            const m = text.match(/([.,])(\d{1,2})\s*$/)!
            const intPart = text.slice(0, m.index).replace(/\D/g, '')
            setFromDigits(intPart + m[2].padEnd(2, '0'), text.trim().startsWith('-'))
          }
        }}
        className={cn('tnum w-full min-w-0 bg-transparent font-semibold text-fg outline-none', size === 'lg' ? 'text-2xl tracking-tight' : 'text-sm')}
      />
    </div>
  )
}

import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import type { CardAppearance, CardBrand } from '@/domain/model'
import { cn, withAlpha } from '@/lib/utils'

/** Marca da bandeira desenhada (sem imagens externas). */
export function BrandMark({ brand, color = '#fff', className }: { brand: CardBrand; color?: string; className?: string }) {
  switch (brand) {
    case 'mastercard':
      return (
        <svg viewBox="0 0 48 30" className={cn('h-[1.6em]', className)} aria-label="Mastercard">
          <circle cx="17" cy="15" r="12" fill="#eb001b" />
          <circle cx="31" cy="15" r="12" fill="#f79e1b" />
          <path d="M24 5.4a12 12 0 0 1 0 19.2 12 12 0 0 1 0-19.2Z" fill="#ff5f00" />
        </svg>
      )
    case 'visa':
      return (
        <span className={cn('text-[1.35em] font-black italic leading-none tracking-[-0.04em]', className)} style={{ color }} aria-label="Visa">
          VISA
        </span>
      )
    case 'elo':
      return (
        <span className={cn('inline-flex items-center gap-[0.15em] text-[1.25em] font-bold lowercase leading-none tracking-[-0.03em]', className)} style={{ color }} aria-label="Elo">
          <span className="inline-flex gap-[2px]" aria-hidden>
            <i className="block size-[0.32em] rounded-full bg-[#ffcb05]" />
            <i className="block size-[0.32em] rounded-full bg-[#00a4e0]" />
            <i className="block size-[0.32em] rounded-full bg-[#ef4123]" />
          </span>
          elo
        </span>
      )
    case 'amex':
      return (
        <span className={cn('rounded-[3px] border px-1 py-px text-[0.8em] font-extrabold uppercase leading-none tracking-[0.04em]', className)} style={{ color, borderColor: withAlpha('#ffffff', 0.5) }} aria-label="American Express">
          Amex
        </span>
      )
    case 'hipercard':
      return (
        <span className={cn('rounded-[3px] bg-[#b3131b] px-1.5 py-0.5 text-[0.8em] font-bold leading-none text-white', className)} aria-label="Hipercard">
          Hipercard
        </span>
      )
    case 'diners':
      return (
        <span className={cn('text-[0.95em] font-semibold leading-none', className)} style={{ color }} aria-label="Diners Club">
          Diners Club
        </span>
      )
    default:
      return null
  }
}

export function cardBackground(a: CardAppearance): CSSProperties {
  switch (a.style) {
    case 'solid':
      return { background: a.color1 }
    case 'metal':
      return {
        background: `linear-gradient(${a.angle}deg, ${a.color1} 0%, ${a.color2} 48%, ${a.color1} 70%, ${a.color2} 100%)`,
      }
    case 'glass':
      return {
        background: `linear-gradient(${a.angle}deg, ${withAlpha(a.color1, 0.55)}, ${withAlpha(a.color2, 0.4)})`,
      }
    case 'aurora':
      return {
        background: `radial-gradient(120% 140% at 0% 0%, ${a.color1} 0%, transparent 55%), radial-gradient(120% 140% at 100% 100%, ${a.color2} 0%, transparent 60%), linear-gradient(${a.angle}deg, ${a.color2}, ${a.color1})`,
      }
    default:
      return { background: `linear-gradient(${a.angle}deg, ${a.color1}, ${a.color2})` }
  }
}

interface CardVisualProps {
  appearance: CardAppearance
  brand: CardBrand
  title: string
  subtitle?: string
  last4?: string
  /** Texto pequeno no canto superior (ex.: "Bloqueado"). */
  tag?: ReactNode
  footerLeft?: ReactNode
  footerRight?: ReactNode
  className?: string
  interactive?: boolean
  dimmed?: boolean
  onClick?: () => void
  ariaLabel?: string
}

/**
 * Cartão físico renderizado (proporção ISO 1,586). Materiais: gradiente, sólido,
 * metal escovado, vidro e aurora; efeitos: brilho, granulado, ondas, círculos,
 * linhas e holográfico. O reflexo de luz acompanha o ponteiro.
 */
export function CardVisual({
  appearance,
  brand,
  title,
  subtitle,
  last4,
  tag,
  footerLeft,
  footerRight,
  className,
  interactive = true,
  dimmed,
  onClick,
  ariaLabel,
}: CardVisualProps) {
  const ref = useRef<HTMLDivElement>(null)
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !ref.current || e.pointerType === 'touch') return
    const r = ref.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 100
    const y = ((e.clientY - r.top) / r.height) * 100
    ref.current.style.setProperty('--mx', `${x}%`)
    ref.current.style.setProperty('--my', `${y}%`)
    ref.current.style.setProperty('--hx', `${Math.round(x * 3.6)}`)
  }
  const onLeave = () => {
    ref.current?.style.setProperty('--mx', '50%')
    ref.current?.style.setProperty('--my', '30%')
  }
  const text = appearance.textColor
  const Comp = onClick ? 'button' : 'div'
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn('block w-full text-left outline-none', onClick && 'focus-visible:[&>div]:ring-2 focus-visible:[&>div]:ring-primary', className)}
    >
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className={cn('pcard', `pcard-style-${appearance.style}`, dimmed && 'grayscale-[0.7] opacity-70')}
        style={{ ...cardBackground(appearance), ['--card-text' as string]: text }}
      >
        {appearance.effect !== 'none' && <div className={cn('pcard-layer', `pcard-fx-${appearance.effect}`)} />}
        <div className="pcard-layer pcard-light" />
        <div className="relative z-[1] flex h-full flex-col justify-between p-[6.5cqw]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[5.4cqw] font-semibold leading-tight tracking-[-0.01em]">{title}</p>
              {subtitle && (
                <p className="mt-[0.6cqw] truncate text-[3.6cqw] leading-tight" style={{ color: withAlpha(text, 0.72) }}>
                  {subtitle}
                </p>
              )}
            </div>
            {tag && (
              <span
                className="shrink-0 rounded-full px-[2.4cqw] py-[0.8cqw] text-[3.2cqw] font-semibold leading-none"
                style={{ background: withAlpha(text, 0.16), color: text }}
              >
                {tag}
              </span>
            )}
          </div>
          <div className="flex items-center gap-[3cqw]">
            {appearance.showChip && <span className="pcard-chip relative block h-[9cqw] w-[12cqw] overflow-hidden rounded-[1.6cqw]" aria-hidden />}
            {last4 && (
              <span className="tnum text-[4.4cqw] font-medium tracking-[0.14em]" style={{ color: withAlpha(text, 0.88) }}>
                •••• {last4}
              </span>
            )}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 text-[3.6cqw] leading-tight" style={{ color: withAlpha(text, 0.8) }}>
              {footerLeft}
            </div>
            <div className="flex shrink-0 items-end gap-2 text-[3.6cqw]" style={{ color: withAlpha(text, 0.85) }}>
              {footerRight}
              <span className="text-[4.2cqw]">
                <BrandMark brand={brand} color={text} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </Comp>
  )
}

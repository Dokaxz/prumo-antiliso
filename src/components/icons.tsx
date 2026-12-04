import {
  Baby,
  Bike,
  Bitcoin,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Car,
  CircleDashed,
  CirclePlus,
  Cloud,
  Coffee,
  Coins,
  Cpu,
  CreditCard,
  Croissant,
  Dumbbell,
  Film,
  Fuel,
  Gamepad2,
  Gem,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  KeyRound,
  Landmark,
  Laptop,
  Mountain,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Popcorn,
  Receipt,
  Repeat,
  RotateCcw,
  Sandwich,
  School,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Target,
  Ticket,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Umbrella,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  Droplets,
  Banknote,
  type LucideIcon,
} from 'lucide-react'
import { useFinance } from '@/data/store'
import { cn, withAlpha } from '@/lib/utils'

/** Registro de ícones selecionáveis (categorias, metas, recorrências). */
export const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-cart': ShoppingCart,
  car: Car,
  bus: Bus,
  fuel: Fuel,
  house: House,
  repeat: Repeat,
  popcorn: Popcorn,
  'shopping-bag': ShoppingBag,
  'heart-pulse': HeartPulse,
  pill: Pill,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  cpu: Cpu,
  laptop: Laptop,
  smartphone: Smartphone,
  wifi: Wifi,
  zap: Zap,
  droplets: Droplets,
  receipt: Receipt,
  tv: Tv,
  music: Music,
  film: Film,
  'gamepad-2': Gamepad2,
  dumbbell: Dumbbell,
  plane: Plane,
  'paw-print': PawPrint,
  gift: Gift,
  shirt: Shirt,
  coffee: Coffee,
  croissant: Croissant,
  sandwich: Sandwich,
  pizza: Pizza,
  bike: Bike,
  store: Store,
  baby: Baby,
  wrench: Wrench,
  sparkles: Sparkles,
  briefcase: Briefcase,
  school: School,
  'trending-up': TrendingUp,
  'rotate-ccw': RotateCcw,
  'circle-plus': CirclePlus,
  'circle-dashed': CircleDashed,
  'piggy-bank': PiggyBank,
  wallet: Wallet,
  banknote: Banknote,
  coins: Coins,
  'hand-coins': HandCoins,
  landmark: Landmark,
  'building-2': Building2,
  'credit-card': CreditCard,
  ticket: Ticket,
  truck: Truck,
  target: Target,
  shield: Shield,
  umbrella: Umbrella,
  mountain: Mountain,
  'key-round': KeyRound,
  gem: Gem,
  cloud: Cloud,
  trophy: Trophy,
  bitcoin: Bitcoin,
}

export const ICON_KEYS = Object.keys(ICONS)

export function IconByName({ name, className }: { name?: string; className?: string }) {
  const I = (name && ICONS[name]) || CircleDashed
  return <I className={className} aria-hidden />
}

/** Ícone em pastilha colorida (identidade de categoria, conta, meta...). */
export function IconTile({
  name,
  color,
  size = 'md',
  className,
}: {
  name?: string
  color: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const mono = useFinance((st) => st.data.settings.monochrome)
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[calc(var(--r-ctl)+1px)]',
        mono && 'bg-surface-3 text-fg-2',
        size === 'sm' ? 'size-7 [&>svg]:size-3.5' : size === 'lg' ? 'size-11 [&>svg]:size-5' : 'size-9 [&>svg]:size-[18px]',
        className,
      )}
      style={mono ? undefined : { background: withAlpha(color, 0.16), color }}
    >
      <IconByName name={name} />
    </span>
  )
}

/** Marca do Antiliso: uma linha que sobe em ziguezague — nada de ficar liso. */
export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 64 64" className="size-7 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="16" fill="var(--primary)" />
        <path d="M13 43 L25 31 L33 39 L51 21" fill="none" stroke="var(--primary-fg)" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {withText && <span className="text-[17px] font-semibold tracking-[-0.03em] text-fg">antiliso</span>}
    </span>
  )
}

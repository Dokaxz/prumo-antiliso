import {
  ArrowLeftRight,
  CalendarDays,
  ChartColumn,
  ChartLine,
  CreditCard,
  Landmark,
  LayoutDashboard,
  Repeat,
  Settings,
  Target,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export const NAV_GROUPS: Array<{ label?: string; items: NavItem[] }> = [
  {
    items: [
      { to: '/', label: 'Início', icon: LayoutDashboard },
      { to: '/movimentacoes', label: 'Movimentações', icon: ArrowLeftRight },
      { to: '/calendario', label: 'Calendário', icon: CalendarDays },
    ],
  },
  {
    label: 'Carteira',
    items: [
      { to: '/contas', label: 'Contas', icon: Landmark },
      { to: '/cartoes', label: 'Cartões de crédito', icon: CreditCard },
    ],
  },
  {
    label: 'Planejamento',
    items: [
      { to: '/recorrentes', label: 'Assinaturas', icon: Repeat },
      { to: '/planejamento', label: 'Metas e orçamento', icon: Target },
      { to: '/investimentos', label: 'Investimentos', icon: ChartLine },
    ],
  },
  {
    label: 'Análise',
    items: [{ to: '/relatorios', label: 'Relatórios', icon: ChartColumn }],
  },
]

export const SETTINGS_ITEM: NavItem = { to: '/configuracoes', label: 'Configurações', icon: Settings }

export const MOBILE_PRIMARY: NavItem[] = [
  { to: '/', label: 'Início', icon: LayoutDashboard },
  { to: '/movimentacoes', label: 'Extrato', icon: ArrowLeftRight },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard },
]

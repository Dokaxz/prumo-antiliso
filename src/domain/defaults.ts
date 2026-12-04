import { uid, nowStamp } from '@/lib/utils'
import { parseAppData, SCHEMA_VERSION, type AppData, type CardAppearance, type Category, type CategoryKind } from './model'

type SeedCategory = [name: string, icon: string, color: string]

const EXPENSE: SeedCategory[] = [
  ['Alimentação', 'utensils', '#eb6834'],
  ['Mercado', 'shopping-cart', '#eda100'],
  ['Transporte', 'car', '#2a78d6'],
  ['Moradia', 'house', '#6250d6'],
  ['Assinaturas', 'repeat', '#e87ba4'],
  ['Lazer', 'popcorn', '#1baf7a'],
  ['Compras', 'shopping-bag', '#e34948'],
  ['Saúde', 'heart-pulse', '#0ca30c'],
  ['Educação', 'graduation-cap', '#3aa0c8'],
  ['Tecnologia', 'cpu', '#7C6CF0'],
  ['Tarifas e encargos', 'receipt', '#a1745a'],
  ['Outros', 'circle-dashed', '#8b93a1'],
]

const INCOME: SeedCategory[] = [
  ['Salário', 'briefcase', '#1baf7a'],
  ['Bolsa de estágio', 'school', '#3aa0c8'],
  ['Freelance', 'laptop', '#7C6CF0'],
  ['Rendimentos', 'trending-up', '#0ca30c'],
  ['Reembolsos', 'rotate-ccw', '#eda100'],
  ['Outras receitas', 'circle-plus', '#8b93a1'],
]

function seed(list: SeedCategory[], kind: CategoryKind): Category[] {
  return list.map(([name, icon, color]) => ({
    id: uid(),
    name,
    kind,
    icon,
    color,
    archived: false,
    createdAt: nowStamp(),
  }))
}

export function defaultCategories(): Category[] {
  return [...seed(EXPENSE, 'expense'), ...seed(INCOME, 'income')]
}

export function createEmptyData(): AppData {
  const data = parseAppData({ version: SCHEMA_VERSION })
  data.categories = defaultCategories()
  return data
}

export const CARD_PRESETS: Array<{ name: string; appearance: CardAppearance }> = [
  { name: 'Preto', appearance: { style: 'solid', color1: '#0a0a0a', color2: '#0a0a0a', angle: 135, textColor: '#fafafa', effect: 'lines', showChip: true } },
  { name: 'Branco', appearance: { style: 'gradient', color1: '#fafafa', color2: '#d9d9d9', angle: 150, textColor: '#0a0a0a', effect: 'grain', showChip: true } },
  { name: 'Grafite', appearance: { style: 'metal', color1: '#3d3d3d', color2: '#121212', angle: 160, textColor: '#f2f2f2', effect: 'grain', showChip: true } },
  { name: 'Platina', appearance: { style: 'metal', color1: '#ececec', color2: '#a9a9a9', angle: 150, textColor: '#141414', effect: 'shine', showChip: true } },
  { name: 'Vidro fosco', appearance: { style: 'glass', color1: '#ffffff', color2: '#4d4d4d', angle: 135, textColor: '#ffffff', effect: 'none', showChip: false } },
  { name: 'Azul profundo', appearance: { style: 'gradient', color1: '#2F6BFF', color2: '#0b1640', angle: 135, textColor: '#ffffff', effect: 'shine', showChip: true } },
  { name: 'Violeta', appearance: { style: 'gradient', color1: '#7C6CF0', color2: '#2a1a6e', angle: 145, textColor: '#ffffff', effect: 'waves', showChip: true } },
  { name: 'Coral', appearance: { style: 'gradient', color1: '#eb6834', color2: '#a3214f', angle: 135, textColor: '#ffffff', effect: 'circles', showChip: true } },
]

import { z } from 'zod'

/**
 * Modelo de dados do Antiliso. Os schemas zod são a fonte única de verdade:
 * os tipos TypeScript são inferidos deles e os mesmos schemas validam
 * dados carregados do armazenamento, backups importados e linhas do Supabase.
 *
 * Regras gerais:
 *  - Valores monetários: centavos inteiros (Cents).
 *  - Datas: 'AAAA-MM-DD' locais. Mês de referência: 'AAAA-MM'.
 *  - IDs: UUID v4.
 */

export const SCHEMA_VERSION = 1

const id = z.string().min(1)
const cents = z.number().int()
const positiveCents = z.number().int().min(1)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
const monthKey = z.string().regex(/^\d{4}-\d{2}$/, 'Mês inválido')
const color = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Cor inválida')
const stamp = z.string().default(() => new Date().toISOString())
const day = z.number().int().min(1).max(31)
const optText = z.string().optional()
const tags = z.array(z.string()).default([])

// ---------- Contas ----------
export const ACCOUNT_TYPES = ['checking', 'savings', 'wallet', 'cash', 'other'] as const
export const AccountSchema = z.object({
  id,
  name: z.string().min(1),
  institution: z.string().default(''),
  type: z.enum(ACCOUNT_TYPES).default('checking'),
  initialBalance: cents.default(0),
  color: color.default('#2F6BFF'),
  includeInTotal: z.boolean().default(true),
  archived: z.boolean().default(false),
  notes: optText,
  createdAt: stamp,
})

// ---------- Categorias ----------
export const CATEGORY_KINDS = ['income', 'expense'] as const
export const CategorySchema = z.object({
  id,
  name: z.string().min(1),
  kind: z.enum(CATEGORY_KINDS),
  color: color.default('#8b93a1'),
  icon: z.string().default('circle-dashed'),
  archived: z.boolean().default(false),
  createdAt: stamp,
})

// ---------- Receitas e despesas (contas) ----------
export const PAYMENT_METHODS = ['pix', 'debit', 'cash', 'boleto', 'transfer', 'auto_debit', 'other'] as const
export const AttachmentSchema = z.object({
  id,
  name: z.string(),
  type: z.string().default('application/octet-stream'),
  size: z.number().int().min(0).default(0),
})
export const TransactionSchema = z.object({
  id,
  type: z.enum(['income', 'expense']),
  description: z.string().min(1),
  amount: positiveCents,
  date: isoDate,
  categoryId: id,
  accountId: id,
  paymentMethod: z.enum(PAYMENT_METHODS).default('pix'),
  status: z.enum(['paid', 'pending']).default('paid'),
  notes: optText,
  tags,
  attachments: z.array(AttachmentSchema).default([]),
  recurringId: id.optional(),
  /** Identificador do lançamento no extrato importado (evita importar duas vezes). */
  importId: z.string().optional(),
  createdAt: stamp,
})

export const TransferSchema = z.object({
  id,
  fromAccountId: id,
  toAccountId: id,
  amount: positiveCents,
  date: isoDate,
  description: z.string().default('Transferência'),
  notes: optText,
  importId: z.string().optional(),
  createdAt: stamp,
})

// ---------- Cartões de crédito ----------
export const CARD_BRANDS = ['visa', 'mastercard', 'elo', 'amex', 'hipercard', 'diners', 'other'] as const
export const CARD_STYLES = ['gradient', 'solid', 'metal', 'glass', 'aurora'] as const
export const CARD_EFFECTS = ['none', 'shine', 'grain', 'waves', 'circles', 'lines', 'holo'] as const

export const CardAppearanceSchema = z.object({
  style: z.enum(CARD_STYLES).default('gradient'),
  color1: color.default('#1d4ed8'),
  color2: color.default('#0b1640'),
  angle: z.number().min(0).max(360).default(135),
  textColor: color.default('#ffffff'),
  effect: z.enum(CARD_EFFECTS).default('shine'),
  showChip: z.boolean().default(true),
})

export const CreditCardSchema = z.object({
  id,
  name: z.string().min(1),
  nickname: optText,
  issuer: z.string().default(''),
  brand: z.enum(CARD_BRANDS).default('visa'),
  limit: cents.min(0),
  closingDay: day,
  dueDay: day,
  last4: z.string().regex(/^\d{4}$/).optional(),
  status: z.enum(['active', 'blocked', 'cancelled']).default('active'),
  appearance: CardAppearanceSchema.prefault({}),
  paymentAccountId: id.optional(),
  notes: optText,
  createdAt: stamp,
})

export const CARD_ENTRY_TYPES = ['purchase', 'refund', 'adjustment'] as const
export const CardEntrySchema = z.object({
  id,
  cardId: id,
  type: z.enum(CARD_ENTRY_TYPES).default('purchase'),
  description: z.string().min(1),
  amount: positiveCents,
  date: isoDate,
  categoryId: id,
  installments: z.number().int().min(1).max(72).default(1),
  adjustment: z.enum(['debit', 'credit']).optional(),
  invoiceOverride: monthKey.optional(),
  notes: optText,
  tags,
  recurringId: id.optional(),
  refundOf: id.optional(),
  importId: z.string().optional(),
  createdAt: stamp,
})

export const InvoicePaymentSchema = z.object({
  id,
  cardId: id,
  invoiceKey: monthKey,
  amount: positiveCents,
  date: isoDate,
  accountId: id,
  notes: optText,
  importId: z.string().optional(),
  createdAt: stamp,
})

// ---------- Recorrências (assinaturas, contas fixas, receitas fixas) ----------
export const FREQUENCIES = ['weekly', 'biweekly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'yearly'] as const
export const RECURRING_KINDS = ['subscription', 'bill', 'income'] as const
export const RecurringSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('account'), accountId: id }),
  z.object({ kind: z.literal('card'), cardId: id }),
])
export const RecurringSchema = z.object({
  id,
  name: z.string().min(1),
  kind: z.enum(RECURRING_KINDS).default('subscription'),
  amount: positiveCents,
  frequency: z.enum(FREQUENCIES).default('monthly'),
  startDate: isoDate,
  nextDate: isoDate,
  endDate: isoDate.optional(),
  source: RecurringSourceSchema,
  categoryId: id,
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  autoPost: z.boolean().default(true),
  alertDays: z.number().int().min(0).max(30).default(3),
  active: z.boolean().default(true),
  color: color.default('#2F6BFF'),
  icon: z.string().default('repeat'),
  notes: optText,
  createdAt: stamp,
})

// ---------- Planejamento ----------
export const BudgetSchema = z.object({
  id,
  categoryId: id.nullable().default(null),
  amount: positiveCents,
  alertPercent: z.number().int().min(10).max(100).default(80),
  createdAt: stamp,
})

export const GOAL_TYPES = ['saving', 'purchase', 'emergency', 'other'] as const
export const GoalSchema = z.object({
  id,
  name: z.string().min(1),
  type: z.enum(GOAL_TYPES).default('saving'),
  target: positiveCents,
  deadline: isoDate.optional(),
  horizon: z.enum(['short', 'long']).default('short'),
  color: color.default('#2F6BFF'),
  icon: z.string().default('target'),
  tracking: z.enum(['manual', 'account']).default('manual'),
  accountId: id.optional(),
  archived: z.boolean().default(false),
  notes: optText,
  createdAt: stamp,
})

export const GoalContributionSchema = z.object({
  id,
  goalId: id,
  amount: cents.refine((v) => v !== 0, 'Valor não pode ser zero'),
  date: isoDate,
  note: optText,
  createdAt: stamp,
})

// ---------- Investimentos ----------
export const INVESTMENT_TYPES = ['tesouro', 'cdb', 'lci_lca', 'acoes', 'fii', 'etf', 'cripto', 'fundo', 'previdencia', 'outro'] as const
export const InvestmentSchema = z.object({
  id,
  name: z.string().min(1),
  type: z.enum(INVESTMENT_TYPES).default('outro'),
  institution: z.string().default(''),
  ticker: optText,
  quantity: z.number().min(0).optional(),
  color: color.default('#2F6BFF'),
  notes: optText,
  archived: z.boolean().default(false),
  createdAt: stamp,
})

export const InvestmentMovementSchema = z.object({
  id,
  investmentId: id,
  type: z.enum(['contribution', 'withdrawal']),
  amount: positiveCents,
  date: isoDate,
  accountId: id.optional(),
  notes: optText,
  createdAt: stamp,
})

export const InvestmentValuationSchema = z.object({
  id,
  investmentId: id,
  value: cents.min(0),
  date: isoDate,
  createdAt: stamp,
})

// ---------- Configurações ----------
export const WIDGET_IDS = [
  'overview',
  'cashflow',
  'categories',
  'upcoming',
  'cards',
  'patrimony',
  'goals',
  'budgets',
  'byCard',
  'comparison',
  'monthly',
] as const

export const DEFAULT_WIDGETS = WIDGET_IDS.map((wid) => ({ id: wid, visible: true }))

function isKnownWidget(v: unknown): boolean {
  return typeof v === 'string' && (WIDGET_IDS as readonly string[]).includes(v)
}

export const NotificationPrefsSchema = z.object({
  browser: z.boolean().default(false),
  invoices: z.boolean().default(true),
  invoiceDays: z.number().int().min(0).max(30).default(5),
  bills: z.boolean().default(true),
  billDays: z.number().int().min(0).max(30).default(3),
  cardLimit: z.boolean().default(true),
  cardLimitPercent: z.number().int().min(10).max(100).default(80),
  budgets: z.boolean().default(true),
  subscriptions: z.boolean().default(true),
  goals: z.boolean().default(true),
})

export const SettingsSchema = z.object({
  profileName: z.string().default(''),
  theme: z.enum(['dark', 'light', 'system']).default('dark'),
  /** Identidade preto e branco com dourado nos destaques (padrão). Desligado, usa a cor principal e a de destaque. */
  monochrome: z.boolean().default(true),
  primaryColor: color.default('#2F6BFF'),
  accentColor: color.default('#7C6CF0'),
  radius: z.enum(['sharp', 'soft', 'round']).default('soft'),
  hideValues: z.boolean().default(false),
  currency: z.enum(['BRL', 'USD', 'EUR']).default('BRL'),
  dateFormat: z.enum(['dd/MM/yyyy', 'dd/MM/yy', "d 'de' MMM yyyy"]).default('dd/MM/yyyy'),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(0),
  reduceMotion: z.boolean().default(false),
  dashboard: z
    .preprocess(
      // Descarta widgets que não existem mais (ex.: o antigo "VR e VA").
      (v) => (Array.isArray(v) ? v.filter((w) => isKnownWidget((w as { id?: unknown } | null)?.id)) : v),
      z.array(z.object({ id: z.enum(WIDGET_IDS), visible: z.boolean() })),
    )
    .default(() => DEFAULT_WIDGETS.map((w) => ({ ...w }))),
  notifications: NotificationPrefsSchema.prefault({}),
})

export const MetaSchema = z.object({
  createdAt: stamp,
  updatedAt: stamp,
  demo: z.boolean().default(false),
  onboarded: z.boolean().default(false),
  dismissedAlerts: z.record(z.string(), z.string()).default({}),
  notifiedAlerts: z.record(z.string(), z.string()).default({}),
})

export const AppDataSchema = z.object({
  version: z.number().int().default(SCHEMA_VERSION),
  accounts: z.array(AccountSchema).default([]),
  categories: z.array(CategorySchema).default([]),
  transactions: z.array(TransactionSchema).default([]),
  transfers: z.array(TransferSchema).default([]),
  cards: z.array(CreditCardSchema).default([]),
  cardEntries: z.array(CardEntrySchema).default([]),
  invoicePayments: z.array(InvoicePaymentSchema).default([]),
  recurrings: z.array(RecurringSchema).default([]),
  budgets: z.array(BudgetSchema).default([]),
  goals: z.array(GoalSchema).default([]),
  goalContributions: z.array(GoalContributionSchema).default([]),
  investments: z.array(InvestmentSchema).default([]),
  investmentMovements: z.array(InvestmentMovementSchema).default([]),
  investmentValuations: z.array(InvestmentValuationSchema).default([]),
  settings: SettingsSchema.prefault({}),
  meta: MetaSchema.prefault({}),
})

// ---------- Tipos inferidos ----------
export type ID = string
export type Account = z.output<typeof AccountSchema>
export type AccountType = Account['type']
export type Category = z.output<typeof CategorySchema>
export type CategoryKind = Category['kind']
export type Attachment = z.output<typeof AttachmentSchema>
export type Transaction = z.output<typeof TransactionSchema>
export type PaymentMethod = Transaction['paymentMethod']
export type Transfer = z.output<typeof TransferSchema>
export type CardAppearance = z.output<typeof CardAppearanceSchema>
export type CreditCard = z.output<typeof CreditCardSchema>
export type CardBrand = CreditCard['brand']
export type CardStatus = CreditCard['status']
export type CardEntry = z.output<typeof CardEntrySchema>
export type CardEntryType = CardEntry['type']
export type InvoicePayment = z.output<typeof InvoicePaymentSchema>
export type Recurring = z.output<typeof RecurringSchema>
export type RecurringSource = Recurring['source']
export type Frequency = Recurring['frequency']
export type RecurringKind = Recurring['kind']
export type Budget = z.output<typeof BudgetSchema>
export type Goal = z.output<typeof GoalSchema>
export type GoalType = Goal['type']
export type GoalContribution = z.output<typeof GoalContributionSchema>
export type Investment = z.output<typeof InvestmentSchema>
export type InvestmentType = Investment['type']
export type InvestmentMovement = z.output<typeof InvestmentMovementSchema>
export type InvestmentValuation = z.output<typeof InvestmentValuationSchema>
export type NotificationPrefs = z.output<typeof NotificationPrefsSchema>
export type Settings = z.output<typeof SettingsSchema>
export type WidgetId = (typeof WIDGET_IDS)[number]
export type Meta = z.output<typeof MetaSchema>
export type AppData = z.output<typeof AppDataSchema>

export const COLLECTIONS = [
  'accounts',
  'categories',
  'transactions',
  'transfers',
  'cards',
  'cardEntries',
  'invoicePayments',
  'recurrings',
  'budgets',
  'goals',
  'goalContributions',
  'investments',
  'investmentMovements',
  'investmentValuations',
] as const

export type CollectionKey = (typeof COLLECTIONS)[number]
export type EntityOf<K extends CollectionKey> = AppData[K][number]

export const ENTITY_SCHEMAS = {
  accounts: AccountSchema,
  categories: CategorySchema,
  transactions: TransactionSchema,
  transfers: TransferSchema,
  cards: CreditCardSchema,
  cardEntries: CardEntrySchema,
  invoicePayments: InvoicePaymentSchema,
  recurrings: RecurringSchema,
  budgets: BudgetSchema,
  goals: GoalSchema,
  goalContributions: GoalContributionSchema,
  investments: InvestmentSchema,
  investmentMovements: InvestmentMovementSchema,
  investmentValuations: InvestmentValuationSchema,
} as const satisfies Record<CollectionKey, z.ZodType>

/** Garante que todos os widgets conhecidos existam na ordem salva (útil após atualizações). */
export function normalizeWidgets(list: Settings['dashboard']): Settings['dashboard'] {
  const seen = new Set<WidgetId>()
  const out: Settings['dashboard'] = []
  for (const w of list) {
    if (!seen.has(w.id)) {
      seen.add(w.id)
      out.push(w)
    }
  }
  for (const wid of WIDGET_IDS) if (!seen.has(wid)) out.push({ id: wid, visible: true })
  return out
}

/**
 * Limpa dados de recursos que saíram do app antes de validar, para que dados salvos
 * e backups antigos continuem abrindo. Hoje: VR/VA (cartões de benefício, lançamentos
 * de benefício, categorias do tipo benefício e orçamentos dessas categorias).
 */
export function migrateLegacy(input: unknown): unknown {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const src = input as Record<string, unknown>
  const out: Record<string, unknown> = { ...src }
  delete out.benefits
  delete out.benefitEntries
  if (Array.isArray(src.categories)) {
    const removed = new Set<string>()
    out.categories = src.categories.filter((c) => {
      const cat = c as { id?: unknown; kind?: unknown } | null
      if (cat?.kind !== 'benefit') return true
      removed.add(String(cat.id))
      return false
    })
    if (removed.size > 0 && Array.isArray(src.budgets)) {
      out.budgets = src.budgets.filter((b) => !removed.has(String((b as { categoryId?: unknown } | null)?.categoryId)))
    }
  }
  return out
}

/** Valida e normaliza um documento completo (armazenamento ou backup). */
export function parseAppData(input: unknown): AppData {
  const data = AppDataSchema.parse(migrateLegacy(input))
  data.settings.dashboard = normalizeWidgets(data.settings.dashboard)
  return data
}

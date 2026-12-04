import type {
  AccountType,
  CardBrand,
  CardEntryType,
  CardStatus,
  Frequency,
  GoalType,
  InvestmentType,
  PaymentMethod,
  RecurringKind,
  WidgetId,
} from './model'

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  wallet: 'Carteira digital',
  cash: 'Dinheiro em espécie',
  other: 'Outra conta',
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'Pix',
  debit: 'Cartão de débito',
  cash: 'Dinheiro',
  boleto: 'Boleto',
  transfer: 'Transferência / TED',
  auto_debit: 'Débito automático',
  other: 'Outro',
}

export const CARD_BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  diners: 'Diners Club',
  other: 'Outra',
}

export const CARD_STATUS_LABEL: Record<CardStatus, string> = {
  active: 'Ativo',
  blocked: 'Bloqueado',
  cancelled: 'Cancelado',
}

export const CARD_ENTRY_TYPE_LABEL: Record<CardEntryType, string> = {
  purchase: 'Compra',
  refund: 'Estorno',
  adjustment: 'Ajuste manual',
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  bimonthly: 'Bimestral',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual',
}

export const RECURRING_KIND_LABEL: Record<RecurringKind, string> = {
  subscription: 'Assinatura',
  bill: 'Conta fixa',
  income: 'Receita recorrente',
}

export const GOAL_TYPE_LABEL: Record<GoalType, string> = {
  saving: 'Meta de economia',
  purchase: 'Meta de compra',
  emergency: 'Reserva de emergência',
  other: 'Outro objetivo',
}

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  tesouro: 'Tesouro Direto',
  cdb: 'CDB',
  lci_lca: 'LCI / LCA',
  acoes: 'Ações',
  fii: 'Fundos imobiliários (FIIs)',
  etf: 'ETFs',
  cripto: 'Criptomoedas',
  fundo: 'Fundos de investimento',
  previdencia: 'Previdência',
  outro: 'Outros investimentos',
}

export const WIDGET_LABEL: Record<WidgetId, { title: string; hint: string }> = {
  overview: { title: 'Saldo e patrimônio', hint: 'Saldo disponível, contas e cartões' },
  monthly: { title: 'Resumo do período', hint: 'Receitas, despesas e resultado' },
  cashflow: { title: 'Receitas x despesas', hint: 'Fluxo do período selecionado' },
  categories: { title: 'Gastos por categoria', hint: 'Onde o dinheiro foi parar' },
  upcoming: { title: 'Próximos vencimentos', hint: 'Faturas, contas e assinaturas' },
  cards: { title: 'Cartões de crédito', hint: 'Limites e faturas abertas' },
  patrimony: { title: 'Evolução do patrimônio', hint: 'Contas + investimentos − dívidas' },
  goals: { title: 'Metas financeiras', hint: 'Progresso dos objetivos' },
  budgets: { title: 'Orçamento do mês', hint: 'Limites de gastos' },
  byCard: { title: 'Gastos por cartão', hint: 'Distribuição entre cartões' },
  comparison: { title: 'Comparativo de meses', hint: 'Despesas mês a mês' },
}

export const SWATCHES = [
  '#2F6BFF',
  '#2a78d6',
  '#3aa0c8',
  '#1baf7a',
  '#0ca30c',
  '#84b31c',
  '#eda100',
  '#eb6834',
  '#e34948',
  '#e87ba4',
  '#c04fd6',
  '#7C6CF0',
  '#6250d6',
  '#a1745a',
  '#64748b',
  '#8b93a1',
]

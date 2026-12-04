import { useRef } from 'react'
import { useUI, type SheetRequest } from '@/data/ui'
import { CardEntrySheet, CardSheet, InvoicePaymentSheet } from './CardSheets'
import {
  AccountSheet,
  BudgetSheet,
  CategorySheet,
  ContributionSheet,
  GoalSheet,
  InvestmentMovementSheet,
  InvestmentSheet,
  RecurringSheet,
  ValuationSheet,
} from './OtherSheets'
import { TransactionSheet, TransferSheet } from './TransactionSheet'

/** Renderiza o formulário pedido em qualquer lugar do app (um por vez). */
export function SheetHost() {
  const sheet = useUI((s) => s.sheet)
  const close = useUI((s) => s.closeSheet)
  const counter = useRef(0)
  const last = useRef<SheetRequest | null>(null)
  if (sheet !== last.current) {
    last.current = sheet
    counter.current++
  }
  if (!sheet) return null
  const key = counter.current
  switch (sheet.type) {
    case 'transaction':
      return <TransactionSheet key={key} req={sheet} onClose={close} />
    case 'transfer':
      return <TransferSheet key={key} req={sheet} onClose={close} />
    case 'account':
      return <AccountSheet key={key} req={sheet} onClose={close} />
    case 'card':
      return <CardSheet key={key} req={sheet} onClose={close} />
    case 'cardEntry':
      return <CardEntrySheet key={key} req={sheet} onClose={close} />
    case 'invoicePayment':
      return <InvoicePaymentSheet key={key} req={sheet} onClose={close} />
    case 'recurring':
      return <RecurringSheet key={key} req={sheet} onClose={close} />
    case 'budget':
      return <BudgetSheet key={key} req={sheet} onClose={close} />
    case 'goal':
      return <GoalSheet key={key} req={sheet} onClose={close} />
    case 'contribution':
      return <ContributionSheet key={key} req={sheet} onClose={close} />
    case 'investment':
      return <InvestmentSheet key={key} req={sheet} onClose={close} />
    case 'investmentMovement':
      return <InvestmentMovementSheet key={key} req={sheet} onClose={close} />
    case 'valuation':
      return <ValuationSheet key={key} req={sheet} onClose={close} />
    case 'category':
      return <CategorySheet key={key} req={sheet} onClose={close} />
  }
}

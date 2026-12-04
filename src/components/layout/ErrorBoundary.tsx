import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'

interface State {
  error: Error | null
}

/** Se uma tela falhar, mostra um aviso no lugar dela em vez de derrubar o app inteiro. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro na tela:', error, info.componentStack)
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-lg rounded-card border border-line bg-surface p-6 text-center shadow-card">
        <p className="text-[16px] font-semibold text-fg">Esta tela encontrou um problema</p>
        <p className="mt-2 text-[13px] text-fg-3">Seus dados estão salvos. Tente recarregar a página; se persistir, faça um backup em Configurações › Dados.</p>
        <p className="mt-3 rounded-ctl bg-surface-2 px-3 py-2 text-left font-mono text-[11.5px] text-fg-3">{this.state.error.message}</p>
        <Button className="mt-4" variant="primary" onClick={() => window.location.reload()}>
          Recarregar
        </Button>
      </div>
    )
  }
}

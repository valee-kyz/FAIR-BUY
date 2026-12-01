import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

// Keeps a rendering crash (e.g. an unexpected value from one card) from
// blanking the whole app: the user sees a recovery screen instead.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Dashboard render error:', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="grid min-h-screen place-items-center bg-[#f7f8fa] px-4">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-[#0B2545]">Something went wrong</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              This part of the app could not be displayed. Reloading usually fixes it.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="primary-button mt-6 rounded-xl px-6 py-3"
            >
              Reload the app
            </button>
          </div>
        </main>
      )
    }
    return this.props.children
  }
}

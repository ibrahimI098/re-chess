import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Crown, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'

interface AppErrorBoundaryProps {
  children: ReactNode
}

interface AppErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  }

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering issue occurred.',
    }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Re:Chess] Recovered from unexpected error:', error, errorInfo)
  }

  private handleReload = () => {
    window.location.reload()
  }

  private handleResetStuckView = () => {
    try {
      const cleanUrl = `${window.location.origin}${window.location.pathname}`
      window.location.replace(cleanUrl)
    } catch {
      window.location.href = './'
    }
  }

  public render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="min-h-[100dvh] bg-[#1b1a18] text-stone-100 flex items-center justify-center p-4 sm:p-6"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#262421] border border-[#3d3b38] shadow-2xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#95bb4a] to-[#5e8e33] flex items-center justify-center text-white shadow-[0_3px_0_#436624] shrink-0">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#a3d160]">
                Re:Chess Studio Recovery
              </div>
              <h1 className="text-lg font-black text-white leading-snug">
                Your progress is safely saved — let&apos;s refresh the studio
              </h1>
            </div>
          </div>

          <p className="text-sm text-stone-300 leading-relaxed">
            The board ran into a brief hiccup, but your Story stars, streaks, coins, and
            unlocked styles remain safely stored on your device.
          </p>

          <div className="rounded-xl bg-[#1b1a18] border border-[#302e2b] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-[#a3d160] shrink-0" />
            <span>No data was lost. Reloading usually clears this immediately.</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#81b64c] hover:bg-[#95bb4a] text-white font-extrabold text-sm shadow-[0_3px_0_#436624] transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleResetStuckView}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#302e2b] hover:bg-[#3d3b38] border border-[#4a4742] text-stone-100 font-bold text-sm transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#a3d160]" />
              Reset Stuck View
            </button>
          </div>

          {this.state.errorMessage && (
            <details className="text-[11px] text-stone-400 pt-1">
              <summary className="cursor-pointer hover:text-stone-200 select-none">
                Technical details
              </summary>
              <pre className="mt-2 p-2.5 rounded-lg bg-[#1b1a18] border border-[#302e2b] text-stone-300 whitespace-pre-wrap break-words font-mono text-[10px]">
                {this.state.errorMessage}
              </pre>
            </details>
          )}
        </div>
      </div>
    )
  }
}

export default AppErrorBoundary

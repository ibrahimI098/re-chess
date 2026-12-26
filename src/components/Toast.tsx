import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

interface ToastProps {
  message: string | null
  onDismiss: () => void
}

/**
 * Lightweight fixed bottom-right status notification with 2.6s auto-dismiss.
 */
export function Toast({ message, onDismiss }: ToastProps) {
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => {
      onDismissRef.current()
    }, 2600)
    return () => window.clearTimeout(timer)
  }, [message])

  if (!message) return null

  const isWarning = /not enough|requires|invalid|failed/i.test(message)

  return (
    <div
      role="status"
      data-testid="store-toast"
      className={`fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 sm:max-w-sm rounded-xl bg-[#21201d] border shadow-2xl px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-white ${
        isWarning ? 'border-amber-400/70' : 'border-[#81b64c]/70'
      }`}
    >
      {isWarning ? (
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-[#a3d160] shrink-0" />
      )}
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="min-h-[36px] min-w-[36px] -mr-2 inline-flex items-center justify-center rounded-lg text-stone-400 hover:text-white transition touch-manipulation"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

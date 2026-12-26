import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { useEffect } from 'react'

interface ToastProps {
  message: string | null
  onDismiss: () => void
}

/**
 * Lightweight fixed bottom-right status notification with 2.6s auto-dismiss.
 */
export function Toast({ message, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => {
      onDismiss()
    }, 2600)
    return () => window.clearTimeout(timer)
  }, [message, onDismiss])

  if (!message) return null

  const isWarning = /not enough|requires|invalid|failed/i.test(message)

  return (
    <div
      role="status"
      data-testid="store-toast"
      className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl bg-[#21201d] border shadow-2xl px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-white ${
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
        className="p-0.5 rounded text-stone-400 hover:text-white transition"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

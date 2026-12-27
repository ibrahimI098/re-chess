import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
)

if (import.meta.env.PROD && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    const registerSw = () => {
      try {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Ignore SW registration failures in restricted webviews or offline contexts
        })
      } catch {
        // Ignore synchronous errors in restricted environments
      }
    }

    if (typeof window !== 'undefined' && document.readyState !== 'complete') {
      window.addEventListener('load', registerSw, { once: true })
    } else {
      registerSw()
    }
  } catch {
    // Never break app startup in tests or restricted webviews
  }
}

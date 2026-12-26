import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'

export interface FirebaseWebConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket?: string
  messagingSenderId?: string
  appId?: string
  databaseURL?: string
}

const CUSTOM_CONFIG_KEY = 'rechess_firebase_config_v1'

export function parseFirebaseConfigSnippet(input: string): FirebaseWebConfig | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  try {
    const json = JSON.parse(trimmed) as Partial<FirebaseWebConfig>
    if (json.apiKey && json.authDomain && json.projectId) {
      return {
        apiKey: String(json.apiKey).trim(),
        authDomain: String(json.authDomain).trim(),
        projectId: String(json.projectId).trim(),
        storageBucket: json.storageBucket ? String(json.storageBucket).trim() : undefined,
        messagingSenderId: json.messagingSenderId
          ? String(json.messagingSenderId).trim()
          : undefined,
        appId: json.appId ? String(json.appId).trim() : undefined,
        databaseURL: json.databaseURL ? String(json.databaseURL).trim() : undefined,
      }
    }
  } catch {
    // Fall back to JS object literal regex parsing
  }

  const extractField = (key: keyof FirebaseWebConfig): string | undefined => {
    const regex = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`)
    const m = trimmed.match(regex)
    return m?.[1]?.trim()
  }

  const apiKey = extractField('apiKey')
  const authDomain = extractField('authDomain')
  const projectId = extractField('projectId')
  if (!apiKey || !authDomain || !projectId) {
    return null
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: extractField('storageBucket'),
    messagingSenderId: extractField('messagingSenderId'),
    appId: extractField('appId'),
    databaseURL: extractField('databaseURL'),
  }
}

export function getEnvFirebaseConfig(): FirebaseWebConfig | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
  if (!env) return null
  const apiKey = env.VITE_FIREBASE_API_KEY
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN
  const projectId = env.VITE_FIREBASE_PROJECT_ID
  if (!apiKey || !authDomain || !projectId) return null

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  }
}

export function getStoredFirebaseConfig(): FirebaseWebConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(CUSTOM_CONFIG_KEY)
    if (!raw) return null
    return parseFirebaseConfigSnippet(raw)
  } catch {
    return null
  }
}

export function saveCustomFirebaseConfig(cfg: FirebaseWebConfig) {
  localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(cfg))
}

export function clearCustomFirebaseConfig() {
  localStorage.removeItem(CUSTOM_CONFIG_KEY)
}

export function getActiveFirebaseConfig(): FirebaseWebConfig | null {
  return getStoredFirebaseConfig() ?? getEnvFirebaseConfig()
}

export interface FirebaseServiceBundle {
  mode: 'firebase-cloud' | 'local-sandbox'
  app: FirebaseApp | null
  auth: Auth | null
  db: Firestore | null
  projectId?: string
}

export function getFirebaseServices(): FirebaseServiceBundle {
  const cfg = getActiveFirebaseConfig()
  if (!cfg) {
    return { mode: 'local-sandbox', app: null, auth: null, db: null }
  }

  try {
    const appName = `rechess-${cfg.projectId}-${cfg.apiKey.slice(-6)}`
    const existing = getApps().find((a) => a.name === appName)
    const app = existing ?? initializeApp(cfg, appName)
    const auth = getAuth(app)
    const db = getFirestore(app)
    return {
      mode: 'firebase-cloud',
      app,
      auth,
      db,
      projectId: cfg.projectId,
    }
  } catch {
    return { mode: 'local-sandbox', app: null, auth: null, db: null }
  }
}

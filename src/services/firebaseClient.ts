import type { FirebaseApp } from 'firebase/app'
import type { Auth } from 'firebase/auth'
import type { Firestore } from 'firebase/firestore'

export interface FirebaseWebConfig {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket?: string
  messagingSenderId?: string
  appId?: string
  databaseURL?: string
}

export type FirebaseAppModule = typeof import('firebase/app')
export type FirebaseAuthModule = typeof import('firebase/auth')
export type FirebaseFirestoreModule = typeof import('firebase/firestore')

export interface FirebaseSdkModules {
  app: FirebaseAppModule
  auth: FirebaseAuthModule
  firestore: FirebaseFirestoreModule
}

export interface FirebaseServiceBundle {
  mode: 'firebase-cloud' | 'local-sandbox'
  app: FirebaseApp | null
  auth: Auth | null
  db: Firestore | null
  projectId?: string
  sdk?: FirebaseSdkModules
}

const CUSTOM_CONFIG_KEY = 'rechess_firebase_config_v1'
const APP_NAME_PREFIX = 'rechess-'
const MAX_CONFIG_SNIPPET_LENGTH = 8192

const PROJECT_ID_RE = /^[a-z0-9](?:[a-z0-9-]{2,28}[a-z0-9])?$/
const API_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/
const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
const FIREBASE_DB_HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:firebaseio\.com|firebasedatabase\.app)$/i
const STORAGE_BUCKET_RE = /^[a-z0-9][a-z0-9._-]{1,126}[a-z0-9]$/i
const SENDER_ID_RE = /^[0-9]{4,32}$/
const APP_ID_RE = /^[A-Za-z0-9:_-]{4,128}$/
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const LOCAL_SANDBOX_BUNDLE: FirebaseServiceBundle = {
  mode: 'local-sandbox',
  app: null,
  auth: null,
  db: null,
}

let loadedSdkPromise: Promise<FirebaseSdkModules> | null = null
let loadedSdkCache: FirebaseSdkModules | null = null
let cachedCloudBundle: FirebaseServiceBundle | null = null
let cachedCloudAppName: string | null = null

function hashFirebaseConfig(cfg: FirebaseWebConfig): string {
  const sig = [
    cfg.apiKey,
    cfg.authDomain,
    cfg.projectId,
    cfg.storageBucket ?? '',
    cfg.messagingSenderId ?? '',
    cfg.appId ?? '',
    cfg.databaseURL ?? '',
  ].join('|')
  let h = 2166136261
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

function getAppNameForConfig(cfg: FirebaseWebConfig): string {
  return `${APP_NAME_PREFIX}${cfg.projectId}-${hashFirebaseConfig(cfg)}`
}

function isValidAuthDomain(val: string): boolean {
  if (!val || val.length > 253) return false
  if (/[\s/?#@:\\]/.test(val)) return false
  return HOSTNAME_RE.test(val)
}

function isValidDatabaseUrl(val: string): boolean {
  if (!val || val.length > 256 || /\s/.test(val)) return false
  try {
    const parsed = new URL(val)
    if (parsed.protocol !== 'https:') return false
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false
    if (parsed.pathname !== '/' && parsed.pathname !== '') return false
    return FIREBASE_DB_HOST_RE.test(parsed.hostname)
  } catch {
    return false
  }
}

function validateFirebaseWebConfig(
  candidate: Partial<Record<keyof FirebaseWebConfig, unknown>>
): FirebaseWebConfig | null {
  if (
    typeof candidate.apiKey !== 'string' ||
    typeof candidate.authDomain !== 'string' ||
    typeof candidate.projectId !== 'string'
  ) {
    return null
  }

  const apiKey = candidate.apiKey.trim()
  const authDomain = candidate.authDomain.trim()
  const projectId = candidate.projectId.trim()

  if (!API_KEY_RE.test(apiKey)) return null
  if (!isValidAuthDomain(authDomain)) return null
  if (!PROJECT_ID_RE.test(projectId)) return null

  let storageBucket: string | undefined
  if (candidate.storageBucket !== undefined && candidate.storageBucket !== '') {
    if (typeof candidate.storageBucket !== 'string') return null
    const clean = candidate.storageBucket.trim()
    if (!STORAGE_BUCKET_RE.test(clean)) return null
    storageBucket = clean
  }

  let messagingSenderId: string | undefined
  if (candidate.messagingSenderId !== undefined && candidate.messagingSenderId !== '') {
    if (typeof candidate.messagingSenderId !== 'string') return null
    const clean = candidate.messagingSenderId.trim()
    if (!SENDER_ID_RE.test(clean)) return null
    messagingSenderId = clean
  }

  let appId: string | undefined
  if (candidate.appId !== undefined && candidate.appId !== '') {
    if (typeof candidate.appId !== 'string') return null
    const clean = candidate.appId.trim()
    if (!APP_ID_RE.test(clean)) return null
    appId = clean
  }

  let databaseURL: string | undefined
  if (candidate.databaseURL !== undefined && candidate.databaseURL !== '') {
    if (typeof candidate.databaseURL !== 'string') return null
    const clean = candidate.databaseURL.trim()
    if (!isValidDatabaseUrl(clean)) return null
    databaseURL = clean
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    databaseURL,
  }
}

function cleanupStaleFirebaseApps(keepAppName?: string): void {
  if (cachedCloudAppName && cachedCloudAppName !== keepAppName) {
    cachedCloudBundle = null
    cachedCloudAppName = null
  }
  if (!loadedSdkCache) return
  try {
    for (const app of loadedSdkCache.app.getApps()) {
      if (app.name.startsWith(APP_NAME_PREFIX) && app.name !== keepAppName) {
        void loadedSdkCache.app.deleteApp(app).catch(() => {})
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

export function parseFirebaseConfigSnippet(input: string): FirebaseWebConfig | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > MAX_CONFIG_SNIPPET_LENGTH) return null

  try {
    const json = JSON.parse(trimmed, (key, value) =>
      FORBIDDEN_KEYS.has(key) ? undefined : value
    ) as unknown
    if (json && typeof json === 'object' && !Array.isArray(json)) {
      const validated = validateFirebaseWebConfig(
        json as Partial<Record<keyof FirebaseWebConfig, unknown>>
      )
      if (validated) return validated
      // Reject explicitly invalid JSON object rather than falling back to loose regex extraction
      return null
    }
  } catch {
    // Fall back to JS object literal regex parsing
  }

  const extractField = (key: keyof FirebaseWebConfig): string | undefined => {
    const regex = new RegExp(
      `(?:^|[\\s,{;])(?:(["'])${key}\\1|${key})\\s*:\\s*(["'])([^"'\\r\\n]{1,256})\\2`
    )
    const m = trimmed.match(regex)
    return m?.[3]?.trim()
  }

  return validateFirebaseWebConfig({
    apiKey: extractField('apiKey'),
    authDomain: extractField('authDomain'),
    projectId: extractField('projectId'),
    storageBucket: extractField('storageBucket'),
    messagingSenderId: extractField('messagingSenderId'),
    appId: extractField('appId'),
    databaseURL: extractField('databaseURL'),
  })
}

export function getEnvFirebaseConfig(): FirebaseWebConfig | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
  if (!env) return null
  return validateFirebaseWebConfig({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  })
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
  const validated = validateFirebaseWebConfig(cfg)
  if (!validated) {
    throw new Error('Invalid Firebase configuration.')
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(validated))
    }
  } catch {
    // Ignore quota or restricted storage errors
  }
  cleanupStaleFirebaseApps(getAppNameForConfig(validated))
}

export function clearCustomFirebaseConfig() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CUSTOM_CONFIG_KEY)
    }
  } catch {
    // Ignore storage errors
  }
  const envCfg = getEnvFirebaseConfig()
  cleanupStaleFirebaseApps(envCfg ? getAppNameForConfig(envCfg) : undefined)
}

export function getActiveFirebaseConfig(): FirebaseWebConfig | null {
  return getStoredFirebaseConfig() ?? getEnvFirebaseConfig()
}

async function importFirebaseSdkModules(): Promise<FirebaseSdkModules> {
  if (loadedSdkCache) return loadedSdkCache
  if (!loadedSdkPromise) {
    loadedSdkPromise = Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore'),
    ])
      .then(([app, auth, firestore]) => {
        loadedSdkCache = { app, auth, firestore }
        return loadedSdkCache
      })
      .catch((err) => {
        loadedSdkPromise = null
        throw err
      })
  }
  return loadedSdkPromise
}

function getOrInitializeFirestore(
  firestoreMod: FirebaseFirestoreModule,
  app: FirebaseApp
): Firestore {
  try {
    return firestoreMod.initializeFirestore(app, { ignoreUndefinedProperties: true })
  } catch {
    return firestoreMod.getFirestore(app)
  }
}

/**
 * Dynamically loads and initializes the Firebase SDK ONLY when a valid Firebase config
 * is active (keeping ~726 KB of Firebase SDK out of the initial bundle for offline users).
 */
export async function loadFirebaseServices(): Promise<FirebaseServiceBundle> {
  const cfg = getActiveFirebaseConfig()
  if (!cfg) {
    cachedCloudBundle = null
    cachedCloudAppName = null
    return LOCAL_SANDBOX_BUNDLE
  }

  const appName = getAppNameForConfig(cfg)
  if (cachedCloudBundle && cachedCloudAppName === appName) {
    return cachedCloudBundle
  }

  try {
    const sdk = await importFirebaseSdkModules()
    const existing = sdk.app.getApps().find((a) => a.name === appName)
    const app = existing ?? sdk.app.initializeApp(cfg, appName)
    const auth = sdk.auth.getAuth(app)
    const db = getOrInitializeFirestore(sdk.firestore, app)
    const bundle: FirebaseServiceBundle = {
      mode: 'firebase-cloud',
      app,
      auth,
      db,
      projectId: cfg.projectId,
      sdk,
    }
    cachedCloudBundle = bundle
    cachedCloudAppName = appName
    return bundle
  } catch {
    return LOCAL_SANDBOX_BUNDLE
  }
}

/**
 * Synchronous accessor returning the cached Firebase cloud bundle if already loaded
 * for the active config, otherwise returning the local-sandbox bundle without importing Firebase.
 */
export function getFirebaseServices(): FirebaseServiceBundle {
  const cfg = getActiveFirebaseConfig()
  if (!cfg) {
    cachedCloudBundle = null
    cachedCloudAppName = null
    return LOCAL_SANDBOX_BUNDLE
  }

  const appName = getAppNameForConfig(cfg)
  if (cachedCloudBundle && cachedCloudAppName === appName) {
    return cachedCloudBundle
  }

  return LOCAL_SANDBOX_BUNDLE
}

/* Re:Chess Production PWA Service Worker (zero-dependency, v3)
 * - Network-first for HTML/navigation requests (always serves fresh deployments, offline shell fallback)
 * - Cache-first for immutable content-hashed Vite bundles (/assets/*-[hash].js|css) -> 0 redundant mobile re-downloads
 * - Stale-while-revalidate for mutable static shell files (manifest.webmanifest, icon.svg, PNG icons, og-preview.png)
 * - Bounded FIFO cache pruning (MAX_CACHE_ENTRIES) so old deployments never bloat mobile storage
 * - Strictly bypasses Firebase Auth/Firestore/Functions, external APIs, and non-GET requests
 */

const CACHE_VERSION = 're-chess-v3'
const MAX_CACHE_ENTRIES = 80
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './apple-touch-icon.png',
  './og-preview.png',
]

const IMMUTABLE_ASSET_PATTERN = /\/assets\/.+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|png|svg|webp)$/i

const BYPASS_HOST_PATTERNS = [
  /googleapis\.com$/i,
  /firebaseio\.com$/i,
  /firebaseapp\.com$/i,
  /firebase\.com$/i,
  /cloudfunctions\.net$/i,
  /\.a\.run\.app$/i,
  /gstatic\.com$/i,
  /revenuecat\.com$/i,
  /lemonsqueezy\.com$/i,
  /paddle\.com$/i,
  /google-analytics\.com$/i,
  /googletagmanager\.com$/i,
]

function shouldBypassRequest(request, url) {
  if (request.method !== 'GET') return true
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true
  if (url.origin !== self.location.origin) return true
  if (BYPASS_HOST_PATTERNS.some((pattern) => pattern.test(url.hostname))) return true
  if (url.pathname.includes('/__/') || url.pathname.includes('/api/')) return true
  return false
}

function isNavigationRequest(request) {
  if (request.mode === 'navigate') return true
  const accept = request.headers.get('accept') || ''
  return accept.includes('text/html')
}

function isCacheableResponse(response) {
  return Boolean(response && response.ok && response.type === 'basic')
}

async function putAndTrimCache(cache, request, response) {
  await cache.put(request, response)
  const keys = await cache.keys()
  if (keys.length > MAX_CACHE_ENTRIES) {
    const excess = keys.length - MAX_CACHE_ENTRIES
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i])
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(CORE_ASSETS.map((asset) => cache.add(asset)))
      )
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }

  if (shouldBypassRequest(request, url)) {
    return
  }

  if (isNavigationRequest(request)) {
    // Network-first for HTML/navigation with offline shell fallback
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
            const copy = networkResponse.clone()
            caches
              .open(CACHE_VERSION)
              .then((cache) => putAndTrimCache(cache, request, copy))
              .catch(() => {})
          }
          return networkResponse
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION)
          const cached =
            (await cache.match(request)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./'))
          return cached || Response.error()
        })
    )
    return
  }

  // Cache-first for immutable content-hashed Vite chunks (zero wasted mobile revalidation traffic)
  if (IMMUTABLE_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        try {
          const networkResponse = await fetch(request)
          if (isCacheableResponse(networkResponse)) {
            putAndTrimCache(cache, request, networkResponse.clone()).catch(() => {})
          }
          return networkResponse
        } catch {
          return Response.error()
        }
      })
    )
    return
  }

  // Stale-while-revalidate for mutable static assets (manifest, icons, OG image)
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request)
      const revalidate = fetch(request)
        .then((networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
            putAndTrimCache(cache, request, networkResponse.clone()).catch(() => {})
          }
          return networkResponse
        })
        .catch(() => null)

      if (cached) {
        event.waitUntil(revalidate)
        return cached
      }

      const fresh = await revalidate
      return fresh || Response.error()
    })
  )
})

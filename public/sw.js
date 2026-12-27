/* Re:Chess Production PWA Service Worker (zero-dependency)
 * - Network-first for HTML/navigation requests (fresh deployments, offline shell fallback)
 * - Stale-while-revalidate for same-origin static assets (JS/CSS bundles, icon.svg, manifest)
 * - Never caches Firebase Auth/Firestore APIs, external APIs, or non-GET requests
 */

const CACHE_VERSION = 're-chess-v1'
const CORE_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg']

const BYPASS_HOST_PATTERNS = [
  /googleapis\.com$/i,
  /firebaseio\.com$/i,
  /firebaseapp\.com$/i,
  /firebase\.com$/i,
  /gstatic\.com$/i,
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
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {})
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

  // Stale-while-revalidate for static assets (JS/CSS bundles, icon.svg, manifest, etc.)
  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(request)
      const revalidate = fetch(request)
        .then((networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
            cache.put(request, networkResponse.clone()).catch(() => {})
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

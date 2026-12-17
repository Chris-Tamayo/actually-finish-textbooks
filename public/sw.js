/*
 * Offline support: caches the app shell so the site opens without a network after the first visit.
 * - Page loads: network first (so a new deploy shows up), falling back to the cached index.html.
 * - Same-origin static files (hashed JS/CSS in assets/, icons): cache first, filled as they load.
 *   Old hashed files are dropped when CACHE is bumped.
 * - Everything else (the sync API, Cognito) passes straight through.
 * Paths are relative to the registration scope, so it works under /actually-finish-textbooks/.
 */
const CACHE = 'aft-shell-v1'
const SCOPE = self.registration.scope
const INDEX = new URL('./', SCOPE).href
const PRECACHE = [INDEX, 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'].map((p) => new URL(p, SCOPE).href)

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('aft-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function fromNetworkThenCache(request) {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(request)
    if (res.ok) await cache.put(INDEX, res.clone())
    return res
  } catch {
    return (await cache.match(INDEX)) ?? Response.error()
  }
}

async function fromCacheThenNetwork(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok) cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (!url.href.startsWith(SCOPE)) return
  if (request.mode === 'navigate') {
    // Sign-in redirects carry ?code=; let them through untouched.
    if (url.searchParams.has('code') || url.searchParams.has('error')) return
    event.respondWith(fromNetworkThenCache(request))
    return
  }
  if (url.pathname.endsWith('sw.js')) return
  event.respondWith(fromCacheThenNetwork(request))
})

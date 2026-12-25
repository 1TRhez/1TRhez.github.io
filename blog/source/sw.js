// Only anonymous, public, same-origin reading copies and the shelf shell belong
// here. In particular, no API/worker requests, user input or live page snapshots.
const SHELL = 'trhez:offline-shell:v1'
const BOOKS = 'trhez:offline-books:v1'
const SHELF = '/offline/'
const SCRIPT = '/js/offline.js'
const ARTICLE = /^\/\d{4}\/\d{2}\/\d{2}\/[^/?#\\]+\/$/

function articlePath(raw) {
  if (typeof raw !== 'string' || !ARTICLE.test(raw)) return null
  try {
    const path = decodeURIComponent(raw)
    if (!ARTICLE.test(path) || /[\u0000-\u001f\u007f%]/.test(path)) return null
    const clean = new URL(path, self.location.origin).pathname
    return ARTICLE.test(clean) ? clean : null
  } catch { return null }
}

async function download(cache, path) {
  const response = await fetch(path, { credentials: 'omit', cache: 'no-store', redirect: 'error' })
  // A removed or unpublished article must not survive a successful revalidation.
  if ([403, 404, 410].includes(response.status)) await cache.delete(path)
  const type = response.headers.get('Content-Type') || ''
  const valid = path === SCRIPT ? /^(?:application|text)\/(?:javascript|ecmascript)\b/i : /^text\/html\b/i
  if (response.status !== 200 || response.redirected || !valid.test(type) || /private|no-store/i.test(response.headers.get('Cache-Control') || '')) throw new Error('Not cacheable')
  await cache.put(path, response)
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(SHELL)
  await Promise.all([SHELF, SCRIPT].map(path => download(cache, path)))
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

// Serialize saves with removals so a slow download cannot re-add a removed book.
let queue = Promise.resolve()
function update(path, action) {
  const key = '/offline' + path
  queue = queue.then(async () => {
    const cache = await caches.open(BOOKS)
    if (action === 'drop') { await cache.delete(key); return true }
    if (action === 'refresh' && !await cache.match(key)) return false
    await download(cache, key)
    return true
  }).catch(() => false)
  return queue
}

self.addEventListener('message', event => {
  const { type, path: raw, saved } = event.data || {}
  const path = articlePath(raw)
  if (type !== 'orbit:bookmark' || !path || typeof saved !== 'boolean') return
  event.waitUntil(update(path, saved ? 'save' : 'drop').then(ok => {
    event.source?.postMessage({ type: 'orbit:offline', path, saved, ok })
  }))
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search || request.headers.has('Authorization') || request.headers.has('Range')) return
  const path = url.pathname.replace(/\/index\.html$/, '/')
  if (path !== SCRIPT && request.mode !== 'navigate') return
  const article = articlePath(path)
  const copy = path.startsWith(SHELF) && articlePath(path.slice('/offline'.length))
  if (!article && !copy && !['/', SHELF, SCRIPT].includes(path)) return

  // Always serve live content when reachable. Only update an existing copy,
  // never save a page on a visit alone. The offline shell also opens from /.
  const network = fetch(request)
  if (article || copy) event.waitUntil(network.then(response => {
    if ([403, 404, 410].includes(response.status)) return update(article || copy, 'drop')
    if (response.ok) return update(article || copy, 'refresh')
  }, () => {}))
  event.respondWith((async () => {
    let response
    try {
      response = await network
      if (response.status < 500) return response
    } catch { /* offline */ }
    if (article || copy) {
      const book = await (await caches.open(BOOKS)).match('/offline' + (article || copy))
      if (book) return book
    }
    const shell = await (await caches.open(SHELL)).match(path === SCRIPT ? SCRIPT : SHELF)
    return shell || response || Response.error()
  })())
})

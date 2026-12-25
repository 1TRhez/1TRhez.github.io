import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { load } from 'cheerio'

const root = new URL('../blog/', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const origin = 'https://blog.example'
const path = '/2026/12/20/测试/'
const encoded = encodeURI(path)

test('RSS and offline pages only include published content, not inline scripts, forms or private entries', () => {
  let generate
  const hexo = {
    config: { url: origin + '/', title: 'Blog & Notes', description: '<Hello>' },
    extend: { generator: { register: (_, fn) => { generate = fn } } }
  }
  runInNewContext(read('scripts/rss.js'), { hexo, URL, require: createRequire(new URL('scripts/rss.js', root)) })
  const post = {
    path: path.slice(1), title: '<hello> & hi', date: new Date('2026-12-19T16:01:00Z'),
    content: '<h2 id="hello">标题</h2><p>A &amp; B</p><a href="javascript:bad()">not linked</a><script>leak()</script><form>data</form><img src="https://other.example/" onerror="bad()" alt="photo">'
  }
  const entries = [post, ...['password', 'hidden', 'private', 'unlisted'].map(key => ({ ...post, [key]: true, title: 'excluded' })), { ...post, published: false, title: 'draft' }]
  const pages = generate({ posts: { sort: order => { assert.equal(order, '-date'); return { toArray: () => entries } } } })
  assert.equal(pages.length, 3)
  const feed = load(pages.find(r => r.path === 'rss.xml').data, { xml: true })
  assert.equal(feed('item').length, 1)
  assert.equal(feed('item title').text(), post.title)
  assert.equal(feed('item link').text(), origin + encoded)
  assert.equal(feed('item pubDate').text(), 'Sat, 19 Dec 2026 16:01:00 GMT')
  assert.ok(!feed('item description').text().includes('leak()'))
  const article = load(pages.find(r => r.path === `offline${path}index.html`).data)
  assert.equal(article('script,iframe,form,img,article a').length, 0)
  assert.equal(article('h1').text(), post.title)
  assert.equal(article('article p').text(), 'A & B')
  assert.equal(article('link[rel=canonical]').attr('href'), origin + encoded)
  assert.equal(article('meta[name=robots]').attr('content'), 'noindex')
  assert.equal(load(pages[0].data)('#offline-list').length, 1)
})

function fixture() {
  const storage = new Map(), listeners = {}, calls = [], messages = []
  let status = 200, offline = false
  const caches = { async open(name) {
    if (!storage.has(name)) storage.set(name, new Map())
    const data = storage.get(name)
    return {
      async put(path, response) { data.set(path, response.clone()) },
      async match(path) { return data.get(path)?.clone() },
      async delete(path) { return data.delete(path) },
      async keys() { return [...data.keys()].map(path => new URL(path, origin)) }
    }
  } }
  const self = { addEventListener(name, fn) { listeners[name] = fn }, location: new URL(origin), clients: { claim() {} }, skipWaiting() {} }
  async function fetch(request, options) {
    calls.push(request)
    if (offline) throw new Error('offline')
    const file = typeof request === 'string' ? request : new URL(request.url).pathname
    if (options) assert.equal(options.credentials, 'omit')
    return new Response(file, { status, headers: { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html' } })
  }
  runInNewContext(read('source/sw.js'), { self, caches, fetch, URL, Response })
  async function dispatch(type, fields) {
    const waits = []
    let result
    listeners[type]({ ...fields, waitUntil: p => waits.push(p), respondWith: p => { result = p } })
    await Promise.all(waits)
    return result
  }
  const mark = (path, saved) => dispatch('message', { data: { type: 'orbit:bookmark', path, saved }, source: { postMessage: data => messages.push(data) } })
  const visit = (url, init = {}) => dispatch('fetch', { request: { mode: 'navigate', method: 'GET', url: new URL(url, origin).href, headers: new Headers(), ...init } })
  return { dispatch, mark, visit, messages, calls, goOffline: value => { offline = value }, setStatus: code => { status = code } }
}

test('offline reader is network-first, only saves explicitly bookmarked articles, and drops stale copies', async () => {
  const sw = fixture()
  await sw.dispatch('install')
  await sw.dispatch('activate')
  assert.deepEqual(sw.calls, ['/offline/', '/js/offline.js'])
  assert.equal(await (await sw.visit(encoded)).text(), encoded)
  sw.goOffline(true)
  assert.equal(await (await sw.visit(encoded)).text(), '/offline/')
  sw.goOffline(false)
  await sw.mark(path, true)
  assert.equal(sw.messages.at(-1).ok, true)
  assert.equal(sw.messages.at(-1).path, encoded)
  assert.equal(await (await sw.visit(encoded)).text(), encoded)
  sw.goOffline(true)
  assert.equal(await (await sw.visit(encoded + 'index.html')).text(), '/offline' + encoded)
  assert.equal(await (await sw.visit('/')).text(), '/offline/')
  assert.equal(await (await sw.visit('/js/offline.js', { mode: 'no-cors' })).text(), '/js/offline.js')
  await sw.mark(encoded, false)
  assert.equal(await (await sw.visit(encoded)).text(), '/offline/')
  sw.goOffline(false)
  await Promise.all([sw.mark(path, true), sw.mark(path, false)])
  sw.goOffline(true)
  assert.equal(await (await sw.visit(encoded)).text(), '/offline/')
  sw.goOffline(false)
  await sw.mark(encoded, true)
  sw.setStatus(404)
  assert.equal((await sw.visit(encoded)).status, 404)
  sw.goOffline(true)
  assert.equal(await (await sw.visit(encoded)).text(), '/offline/')
})

test('worker ignores APIs, other origins, authenticated requests and query-bearing URLs', async () => {
  const sw = fixture()
  for (const url of ['/api/comments', '/admin/', '/media/a.webp', encoded + '?id=1', 'https://other.example' + encoded, '/auth/status']) {
    assert.equal(await sw.visit(url), undefined)
    await sw.mark(url, true)
  }
  await sw.mark('/2026/12/20/%2F/', true)
  await sw.mark('/2026/12/20/../', true)
  assert.equal(await sw.visit(path, { method: 'POST' }), undefined)
  assert.equal(await sw.visit(path, { headers: new Headers({ Authorization: 'placeholder' }) }), undefined)
  assert.deepEqual(sw.calls, [])
})

test('bookmark bridge uses the local reader collection, supports removal and reports cache completion', async t => {
  const { window } = new JSDOM('<p id="offline-status"></p><ul id="offline-list"></ul>', { url: origin + '/offline/', runScripts: 'outside-only' })
  t.after(() => window.close())
  const stored = [{ path: encoded, title: '<b>Title</b>' }, { path: '/2026/10/01/example/', title: 'Example' }]
  window.localStorage.setItem('trhez:bookmarks', JSON.stringify(stored))
  const sent = []
  const worker = { postMessage: data => sent.push(data) }
  const service = Object.assign(new window.EventTarget(), { register: async () => ({}), ready: Promise.resolve({ active: worker }) })
  Object.defineProperty(window.navigator, 'serviceWorker', { value: service })
  Object.assign(window, { isSecureContext: true, caches: { open: async () => ({ keys: async () => [new Request(new URL('/offline' + encoded, origin))] }) } })
  window.eval(read('source/js/offline.js'))
  await setImmediate()
  assert.equal(sent[0].path, stored[1].path)
  assert.equal(sent[0].saved, true)
  assert.equal(window.document.querySelector('#offline-list a').textContent, stored[0].title)
  assert.equal(window.document.querySelector('#offline-list a').href, origin + encoded)
  window.dispatchEvent(new window.CustomEvent('orbit:bookmark', { detail: { path: encoded, saved: false } }))
  await setImmediate()
  assert.equal(sent.at(-1).saved, false)
  let notice
  window.addEventListener('orbit:offline', event => { notice = event.detail })
  service.dispatchEvent(new window.MessageEvent('message', { data: { type: 'orbit:offline', path: encoded, ok: true, saved: false } }))
  assert.equal(notice.ok, true)
  await setImmediate()
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { build } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { options } from '../studio/bundle.js'

const blog = 'https://blog.example.com'
const path = '/2026/12/20/中文文章/'
test('article views: origin, published paths, parallel visits, expiry and aggregate-only API', async t => {
  const bundle = await build({ ...options, write: false })
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-06-01',
    compatibilityFlags: ['nodejs_compat'], d1Databases: ['DB'],
    bindings: { BLOG_ORIGIN: blog, IP_SECRET: 'a'.repeat(32) },
    async outboundService(request) {
      const url = new URL(request.url)
      assert.equal(url.origin, blog)
      assert.equal(request.method, 'HEAD')
      return new Response(null, { status: url.pathname.includes('missing') ? 404 : 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }
  }))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const sql of readFileSync('studio/migrations/0008_article_views.sql', 'utf8').split(';').filter(s => s.trim())) {
    await db.prepare(sql).run()
  }
  const call = (method, article, ip = '192.0.2.1', origin = blog) => mf.dispatchFetch('https://api.example.com/api/views', {
    method, headers: { Origin: origin, 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: article ? JSON.stringify({ path: article }) : undefined
  })
  assert.equal((await call('POST', path, undefined, 'https://other.example.com')).status, 403)
  assert.equal((await call('OPTIONS')).headers.get('Access-Control-Allow-Origin'), blog)
  assert.equal((await call('POST', '/about/')).status, 400)
  assert.equal((await call('POST', '/2026/12/20/missing/')).status, 404)
  assert.equal((await call('POST', 'x'.repeat(4096))).status, 413)
  const reads = await Promise.all([path, encodeURI(path), path + 'index.html'].map(p => call('POST', p)))
  for (const read of reads) assert.deepEqual(await read.json(), { total: 1 })
  assert.deepEqual(await (await call('POST', path, '192.0.2.2')).json(), { total: 2 })
  const other = '/2026/12/21/other/'
  assert.deepEqual(await (await call('POST', other)).json(), { total: 1 })
  await db.prepare('UPDATE view_windows SET expires_ms=0').run()
  assert.deepEqual(await (await call('POST', path)).json(), { total: 3 })
  assert.deepEqual(await (await call('GET')).json(), { views: { [path]: 3, [other]: 1 } })
  const windows = await db.prepare('SELECT visitor FROM view_windows').all()
  assert.equal(windows.results.length, 1)
  assert.match(windows.results[0].visitor, /^[A-Za-z0-9+/]{43}=$/)
})

test('a hidden tab registers one read only once it becomes visible', async t => {
  const { window } = new JSDOM(`<div id="post-meta">
    <div class="meta-firstline"><span class="post-meta-categories"><span class="post-meta-separator">|</span><a class="post-meta-categories">技术笔记</a></span></div>
    <div class="meta-secondline"></div>
  </div>`, { url: blog + path })
  t.after(() => window.close())
  const { document, location } = window
  Object.defineProperty(document, 'currentScript', { value: { dataset: { api: 'https://api.example.com' } } })
  Object.assign(globalThis, { document, location })
  const mock = t.mock.method(globalThis, 'fetch', async () => globalThis.Response.json({ total: 27 }))
  await import('../blog/source/js/article-views.js')
  assert.equal(mock.mock.callCount(), 0)
  Object.defineProperty(document, 'hidden', { value: false })
  for (let i = 0; i < 2; i++) document.dispatchEvent(new window.Event('visibilitychange'))
  await new Promise(setImmediate)
  assert.equal(mock.mock.callCount(), 1)
  const firstline = document.querySelector('.meta-firstline')
  assert.equal(firstline.lastElementChild.previousElementSibling.className, 'post-meta-separator')
  assert.equal(firstline.lastElementChild.className, 'post-meta-views')
  assert.equal(firstline.lastElementChild.textContent.trim(), '阅读 27')
  assert.equal(document.querySelector('.meta-secondline').children.length, 0)
})

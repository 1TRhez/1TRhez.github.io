import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

const source = readFileSync(new URL('../blog/source/js/discover.js', import.meta.url), 'utf8')
const index = `<search>
  <entry><title>你好</title><url>/2026/11/22/article/</url><content><![CDATA[全文测试 <svg onload=alert()>]]></content><tags><tag>旅行</tag></tags></entry>
  <entry><title>广告</title><url>https://elsewhere.test/2026/10/22/ad/</url></entry>
  <entry><title>ignored</title><url>/about/</url></entry>
</search>`
const projects = '<article class="proj-card"><h3 class="proj-name"><a href="/projects/app/">Studio App</a></h3><p class="proj-sub">博客后台</p></article>'
function setup(t, fetch, path = '/') {
  const { window } = new JSDOM(`<html lang="zh-CN"><body>
    <div id="search-button"><span class="search"><i></i></span></div>
    <div class="feed-tools"></div><h1 class="post-title">你好</h1>
    <div id="post"><article id="article-container"><p>分享内容</p></article><div class="tag_share"></div></div>
  </body></html>`, { runScripts: 'outside-only', url: 'https://blog.example' + path })
  t.after(() => window.close())
  window.fetch = fetch
  const { document } = window
  const el = selector => document.querySelector(selector)
  const key = (key, options = {}) => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, ...options }))
  const query = text => {
    const input = el('#discover input')
    input.value = text
    input.dispatchEvent(new window.Event('input'))
    return [...document.querySelectorAll('.discover-results a')].map(a => a.getAttribute('href'))
  }
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')) }
  window.eval(source)
  return { window, document, el, key, query }
}

test('search replaces Butterfly, supports keyboard, local posts, tags, projects and pages, and rejects foreign links', async t => {
  const calls = []
  const { el, key, query, document } = setup(t, async url => {
    calls.push(url)
    return new Response(url === '/projects/' ? projects : index)
  })
  assert.equal(calls.length, 0)
  let oldSearch = 0
  el('#search-button .search').onclick = () => oldSearch++
  el('#search-button i').click()
  await setImmediate()
  assert.equal(oldSearch, 0)
  assert.equal(document.activeElement, el('#discover input'))
  assert.deepEqual(query('全文 旅行'), ['/2026/11/22/article/'])
  assert.equal(el('#discover svg'), null)
  assert.deepEqual(query('广告'), [])
  assert.deepEqual(query('旅行'), ['/tags/%E6%97%85%E8%A1%8C/', '/2026/11/22/article/'])
  assert.deepEqual(query('studio 后台'), ['/projects/app/'])
  assert.deepEqual(query('gallery'), ['/gallery/'])
  key('ArrowDown')
  assert.equal(document.activeElement, el('.discover-results a'))
  key('k', { ctrlKey: true })
  assert.ok(!el('#discover').open)
  document.documentElement.lang = 'en'
  key('k', { metaKey: true })
  await setImmediate()
  assert.equal(el('#discover-title').textContent, 'Search the site')
  assert.equal(calls.length, 2)
  query('input')
  key('Escape')
  assert.ok(!el('#discover').open)
})

test('random article and search recover from unavailable or invalid indexes', async t => {
  let attempts = 0
  const { el, key, query } = setup(t, async url => {
    if (url === '/projects/') return new Response(projects)
    return ++attempts < 3 ? new Response('<html>404</html>') : new Response(index)
  })
  el('.feed-tools [data-random-post]').click()
  await setImmediate()
  assert.equal(el('#discover a').pathname, '/archives/')
  key('k', { ctrlKey: true })
  await setImmediate()
  assert.deepEqual(query('你好'), [])
  assert.deepEqual(query('后台'), ['/projects/app/'])
  query('你好')
  el('.discover-retry').click()
  await setImmediate()
  assert.equal(el('#discover input').value, '你好')
  assert.equal(el('.discover-results a').pathname, '/2026/11/22/article/')
})

test('share card paints title, summary and QR locally with a clean article URL', async t => {
  const { el, window } = setup(t, () => { throw new Error('no network') }, '/2026/12/23/你好/index.html?tracking=ignore#anchor')
  const lines = [], squares = [], links = []
  window.HTMLCanvasElement.prototype.getContext = () => ({
    createLinearGradient: () => ({ addColorStop() {} }), beginPath() {}, arc() {}, fill() {},
    measureText: s => ({ width: s.length * 32 }), fillText: s => lines.push(s), fillRect: (x,y,w,h) => { if (x >= 712 && y >= 976 && w === h) squares.push(w) }
  })
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA'
  window.navigator.clipboard = { writeText: value => links.push(value) }
  el('[data-share-post]').click()
  const loader = el('script[src="/js/qrcode.js"]')
  window.eval(readFileSync(new URL('../blog/node_modules/qrcode-generator/qrcode.js', import.meta.url), 'utf8'))
  const encoder = window.qrcode
  window.qrcode = (...args) => {
    const qr = encoder(...args)
    const add = qr.addData
    qr.addData = value => { links.push(value); add(value) }
    return qr
  }
  loader.onload()
  await setImmediate()
  el('#discover button.discover-action').click()
  assert.deepEqual(links, Array(2).fill('https://blog.example/2026/12/23/%E4%BD%A0%E5%A5%BD/'))
  assert.ok(lines.includes('你好') && lines.includes('分享内容'))
  assert.ok(squares.length > 100)
  assert.equal(el('#discover a[download]').download, '1TRhez-2026-12-23.png')
  assert.ok(!el('#discover img').hidden)
})

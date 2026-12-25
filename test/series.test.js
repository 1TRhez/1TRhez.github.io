import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'
import { setupSeries } from '../studio/public/admin/series.js'

const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const client = file('blog/source/js/series.js')
const base = 'https://example.org'
const article = (slug, extra = {}) => ({ title: slug, path: '2026/12/25/' + slug + '/', slug,
  date: { format: () => '2026-12-25' }, tags: { data: [{ name: '技术' }] }, ...extra })

function generate(items) {
  let callback
  const hexo = { extend: { generator: { register: (_, generator) => { callback = generator } } } }
  runInNewContext(file('blog/scripts/series.js'), { hexo, URL })
  const output = callback({ posts: { each: fn => items.forEach(fn) } })
  assert.equal(output.path, 'js/series-index.js')
  const window = {}
  runInNewContext(output.data, { window })
  return window.orbitSeriesIndex
}

function page(t, url, html) {
  const { window } = new JSDOM(`<html lang="zh-CN"><body>${html}</body></html>`, { url: base + url, runScripts: 'outside-only' })
  t.after(() => window.close())
  return window
}

test('series index: published post metadata only, built-in lessons and explicit opt-out', () => {
  const index = generate([article('machine-learning-history', { body: 'secret' }), article('machine-learning-intro', { series: '' }),
    article('机器学习', { series: '新专栏', chapter: 2 }), article('draft', { published: false }),
    article('hidden', { hidden: true }), article('private', { private: true }), article('password', { password: 'test' })])
  assert.equal(index.length, 3)
  assert.equal(JSON.stringify(index).includes('secret'), false)
  assert.equal(index.find(i => i.title === 'machine-learning-history').chapter, 1)
  assert.equal(index.find(i => i.title === 'machine-learning-intro').series, '')
  assert.equal(index.find(i => i.title === '机器学习').path, '/2026/12/25/' + encodeURIComponent('机器学习') + '/')
})

test('series shelf: ordering, progress, local resume, safe text and live language change', async t => {
  const w = page(t, '/series/', '<div id="orbit-series"></div>')
  const root = w.document.getElementById('orbit-series')
  const series = '<img onerror=bad>'
  w.orbitSeriesIndex = generate([article('a', { series }), article('b', { series, chapter: 2 }), article('c', { series, chapter: 1 })])
  w.localStorage.setItem('trhez:progress', JSON.stringify({ '/2026/12/25/c/': 96, '/2026/12/25/b/': 15 }))
  w.eval(client)
  assert.equal(root.querySelector('img'), null)
  assert.equal(root.querySelector('progress').value, 1)
  assert.deepEqual([...root.querySelectorAll('li a')].map(el => el.pathname.split('/')[4]), ['c','b','a'])
  assert.equal(root.querySelector('.os-go').href, base + '/2026/12/25/b/?resume=1')
  w.document.documentElement.lang = 'en'
  await setImmediate()
  assert.match(root.textContent, /Continue/)
  w.dispatchEvent(new w.CustomEvent('orbit:progress', { detail: { path: '/2026/12/25/b/', percent: 100 } }))
  assert.equal(root.querySelector('progress').value, 2)
  assert.equal(root.querySelector('.os-go').pathname, '/2026/12/25/a/')
})

test('article chapter navigation excludes itself and its neighbors from related reading', t => {
  const w = page(t, '/2026/12/25/b/', '<div id="post"><article id="article-container">正文</article><div class="relatedPosts"></div></div>')
  w.orbitSeriesIndex = generate(['a','b','c','d'].map((slug, i) => article(slug, { series: '专栏', chapter: i + 1 })).concat(article('e')))
  w.eval(client)
  const { document } = w
  assert.equal(document.querySelector('#article-container').textContent, '正文')
  assert.equal(document.querySelector('.os-summary [aria-current=page]').pathname, w.location.pathname)
  assert.equal(document.querySelectorAll('.os-sequence a').length, 2)
  assert.equal(document.querySelector('.relatedPosts'), null)
  assert.deepEqual([...document.querySelectorAll('.os-related a')].map(el => el.pathname.split('/')[4]), ['d','e'])
})

test('Studio supports existing and new series, valid order and deliberate removal', t => {
  const w = page(t, '/admin/', '<details id="meta"></details>')
  const previous = globalThis.document
  globalThis.document = w.document
  t.after(() => { globalThis.document = previous })
  const ui = setupSeries()
  ui.suggest([{ slug: 'machine-learning-history' }, { slug: 'other', series: '日记' }])
  ui.load({ slug: 'machine-learning-intro' })
  assert.deepEqual(ui.snapshot(), { series: '从零开始学习机器学习', chapter: 2 })
  assert.equal(document.querySelectorAll('datalist option').length, 2)
  document.querySelector('#series').value = ' 新系列 '
  document.querySelector('#chapter').value = '-1'
  assert.throws(() => ui.snapshot(), /正整数/)
  document.querySelector('#chapter').value = '5'
  assert.deepEqual(ui.snapshot(), { series: '新系列', chapter: 5 })
  document.querySelector('#series').value = ''
  assert.deepEqual(ui.snapshot(), { series: '', chapter: null })
})

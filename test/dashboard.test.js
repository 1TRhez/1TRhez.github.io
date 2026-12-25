import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { JSDOM } from 'jsdom'
import { dashboard } from '../studio/dashboard.js'
import { views } from '../studio/views.js'
import { setupDashboard, trend } from '../studio/public/admin/dashboard.js'

const site = 'https://site.example'
const host = 'https://studio.example'
const article = '/2026/03/01/中文/'
const date = '2026-03-01'

test('D1: migration optional, atomic daily counter shares view de-duplication and Shanghai dates, dashboard protects visitor fields', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default {fetch() { return new Response() }}',
    compatibilityDate: '2026-06-01', d1Databases: ['DB']
  }))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  const folder = new URL('../studio/migrations/', import.meta.url)
  const migrate = async file => {
    for (const sql of readFileSync(new URL(file, folder), 'utf8').split(';').filter(s => s.trim())) await db.prepare(sql).run()
  }
  for (const file of readdirSync(folder).filter(f => /^000[1-9]_/.test(f)).sort()) await migrate(file)
  const env = { DB: db, BLOG_ORIGIN: site, IP_SECRET: 'b'.repeat(32) }
  const overview = async (query = '') => (await dashboard(new Request(`${host}/api/admin/dashboard${query}`), env)).json()
  const read = async addr => (await views(new Request(`${host}/api/views`, {
    method: 'POST', body: JSON.stringify({ path: article }), headers: { 'CF-Connecting-IP': addr }
  }), env)).json()
  await db.prepare('INSERT INTO article_views VALUES (?, 2)').bind(article).run()
  assert.equal((await read('192.0.2.1')).total, 3)
  assert.equal((await overview()).daily, null)
  await migrate('0010_daily_views.sql')
  const now = Date.parse(date + 'T00:02:00+08:00')
  t.mock.method(Date, 'now', () => now)
  await db.prepare("UPDATE daily_views SET day='2026-02-01'").run()
  const registrations = await Promise.all([read('192.0.2.2'), read('192.0.2.2')])
  assert.deepEqual(registrations, [{ total: 4 }, { total: 4 }])
  await db.prepare(`INSERT INTO comments(path,name,body,created_ms,location,ip_hash,status,is_owner,recalled) VALUES
    ('/about/','name','visible',?1,'private','private','approved',0,0),
    ('/about/','name','old',?2,'private','private','pending',0,0),
    ('questions:about','name','ask',?1,'private','private','pending',0,0),
    ('/about/','name','private',?1,'private','private','approved',1,0),
    ('/about/','name','private',?1,'private','private','spam',0,0),
    ('/about/','name','private',?1,'private','private','approved',0,1)`).bind(now, now - 180000).run()
  const data = await overview()
  assert.equal(data.views, 4)
  assert.equal(data.today, date)
  assert.deepEqual(data.daily.days, [{ day: '2026-02-01', total: 0 }, { day: date, total: 1 }])
  assert.deepEqual(data.daily.rising, [{ path: article, recent: 1, previous: 0 }])
  assert.equal(data.pending, 1)
  assert.equal(data.questions, 1)
  assert.equal(data.commentsToday, 1)
  assert.equal(data.activity[0].preview, 'ask')
  assert.equal(JSON.stringify(data).includes('private'), false)
  assert.deepEqual(await overview('?alerts=1&since=1'), { latest: 3, unread: 2, questions: 1 })
  assert.deepEqual(await overview('?alerts=1&since=3'), { latest: 0, unread: 0, questions: 0 })
  await assert.rejects(() => overview('?alerts=1&since=-5'), e => e.status === 400)
  assert.deepEqual(await overview('?build=1'), { build: null })
})

test('trend distinguishes unrecorded days from zeros and groups 365 days without double counting', () => {
  const data = { start: '2026-02-27', days: [{ day: date, total: 1 }, { day: '2026-02-27', total: 3 }] }
  assert.deepEqual(trend(data, date, 7).map(b => b.count), [null, null, null, null, 3, 0, 1])
  const months = trend(data, date, 365)
  assert.equal(months[0].from, '2025-03-02')
  assert.equal(months.at(-1).to, date)
  assert.equal(months.reduce((n, a) => n + (a.count || 0), 0), 4)
})

test('Studio renders safe text, heatmap, range controls, queue navigation and optional notifications', async t => {
  const { window } = new JSDOM('<button data-page="dashboard">概览</button><div id="items"></div>', { url: host, pretendToBeVisual: true })
  Object.assign(globalThis, { document: window.document, window })
  t.after(() => { ui.stop(); window.close(); delete globalThis.document; delete globalThis.window })
  const el = selector => document.querySelector(selector)
  const clicks = [], alerts = []
  window.Notification = class { static requestPermission = async () => 'granted' }
  const ui = setupDashboard({
    api: async path => path.includes('alerts') ? { latest: 2, unread: 2, questions: 1 } : path.includes('build') ? { build: null } : {
      latest: 2, today: date, views: 8, commentsToday: 1, pending: 1, questions: 1, drafts: 3, bytes: 200,
      popular: [{ path: article, total: 8 }], blog: site,
      daily: { start: date, days: [{ day: date, total: 4 }], rising: [] },
      activity: [{ preview: '<img src=x>', question: 1, time: 10000, status: 'pending' }]
    },
    allPosts: async () => ({ items: [{ title: '<script>unsafe</script>', slug: '中文', date }] }),
    load: (...args) => clicks.push(args), run: task => task(), toast: text => alerts.push(text)
  })
  await setImmediate()
  assert.equal(el('[data-page]').dataset.unread, '2')
  assert.equal(alerts.length, 1)
  assert.equal(window.localStorage.getItem('studio:notifications'), null)
  await ui.show()
  await setImmediate()
  assert.equal(el('[data-page]').dataset.unread, undefined)
  assert.equal(window.localStorage.getItem('studio:lastSeen'), '2')
  assert.equal(el('.dash-rank a').textContent, '<script>unsafe</script>')
  assert.equal(el('script,img'), null)
  assert.equal(el('.dash-heat').children.length, 365)
  assert.equal(el('.dash-heat button').title, `${date} · 1 篇`)
  assert.equal(el('.dash-bars').children.length, 7)
  el('[data-span="30"]').click()
  assert.equal(el('.dash-bars').children.length, 30)
  el('.dash-activity').click()
  assert.deepEqual(clicks, [['questions', 'pending']])
  el('.dash-notify button').click()
  await setImmediate()
  assert.equal(window.localStorage.getItem('studio:notifications'), 'on')
})

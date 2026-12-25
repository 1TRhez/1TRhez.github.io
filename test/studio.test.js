import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'
import { options } from '../studio/bundle.js'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { parsePost, renderPost } from '../studio/posts.js'

const origin = 'https://studio.example.com'
const blog = 'https://blog.example.com'
const folder = 'blog/source/_posts/'
test('existing Markdown preserves front matter, formulas and Chinese paths', () => {
  for (const file of readdirSync(folder).filter(name => name.endsWith('.md'))) {
    const { meta, post } = parsePost(readFileSync(folder + file, 'utf8'), file.slice(0,-3), 'x')
    const copy = parsePost(renderPost(meta, post, post.date), post.slug, post.sha)
    assert.equal(copy.meta.date, meta.date)
    assert.equal(copy.meta.mathjax, meta.mathjax)
    assert.equal(copy.meta.sticky, meta.sticky)
    assert.equal(copy.post.body.trim(), post.body.trim())
    assert.deepEqual(copy.post.categories, post.categories)
  }
})

async function adminWindow(t, fetch) {
  const { window } = new JSDOM(readFileSync('studio/public/admin/index.html', 'utf8'), {
    url: origin + '/admin/', runScripts: 'outside-only'
  })
  t.after(() => window.close())
  window.scrollTo = () => {}
  window.fetch = (path, options) => path === '/api/admin/me' ? Response.json({ login: 'writer' }) : fetch(path, options)
  const bundle = await build({ entryPoints: ['studio/public/admin/studio.js'], bundle: true, write: false,
    plugins: [{ name: 'mock-writer', setup(builder) {
      builder.onLoad({ filter: /writer\.js$/ }, () => ({
        contents: 'export const setupEditor = () => {}, preview = setupEditor, fit = setupEditor, headline = setupEditor, compress = setupEditor'
      }))
    } }]
  })
  const tick = () => new Promise(resolve => setImmediate(resolve))
  window.eval(bundle.outputFiles[0].text)
  await tick()
  return { window, tick, $: id => window.document.getElementById(id) }
}

test('anonymous inbox keeps local replies across tabs and publishes only on confirmation', async t => {
  const item = { id: 2, question: true, body: '<b>提问</b>', createdAt: '2026-01-01T00:00:00Z', reply: '', status: 'pending' }
  const { window, $, tick } = await adminWindow(t, async (path, options) => {
    if (path === '/api/admin/comments/2' && options.method === 'PATCH') {
      item.reply = JSON.parse(options.body).reply
      item.status = 'approved'
      return Response.json({ id: 2 })
    }
    return Response.json({ items: path === `/api/admin/comments?status=${item.status}&questions=1` ? [item] : [] })
  })
  const click = async selector => { window.document.querySelector(selector).click(); await tick() }
  await click('[data-page=questions]')
  assert.equal($('items').querySelector('p').textContent, item.body)
  const input = $('items').querySelector('textarea')
  input.value = '第一行\n第二行'
  input.dispatchEvent(new window.Event('input'))
  await click('[data-page=comments]')
  assert.equal($('items').querySelector('textarea'), null)
  await click('[data-page=questions]')
  assert.equal($('items').querySelector('textarea').value, input.value)
  window.confirm = () => false
  await click('.question button.primary')
  assert.equal(item.reply, '')
  window.confirm = () => true
  await click('.question button.primary')
  assert.equal(item.reply, input.value)
  assert.equal($('items').querySelector('textarea'), null)
  await click('[data-status=approved]')
  assert.equal($('items').querySelector('textarea').value, item.reply)
})

test('editor combines existing tags across pages with typed tags, saves and clears pin', async t => {
  const saves = []
  const { window, $, tick } = await adminWindow(t, async (path, options) => {
    if (path === '/api/admin/posts') return Response.json({ items: [{ tags: ['甲'] }], next: 20 })
    if (path === '/api/admin/posts?offset=20') return Response.json({ items: [{ tags: ['甲', '乙'] }] })
    assert.match(path, /^\/api\/admin\/drafts\//)
    const data = JSON.parse(options.body)
    saves.push(data)
    return Response.json({ ...data, version: data.version + 1 })
  })
  $('meta').open = true
  await $('meta').ontoggle()
  const tags = $('tagChoices').querySelectorAll('button')
  assert.equal(tags.length, 2)
  $('tags').value = '新标签，甲'
  $('tags').dispatchEvent(new window.Event('input', { bubbles: true }))
  const choice = name => [...tags].find(node => node.textContent === name)
  assert.equal(choice('甲').getAttribute('aria-pressed'), 'true')
  choice('甲').click()
  choice('乙').click()
  $('sticky').value = '3'
  $('sticky').dispatchEvent(new window.Event('input', { bubbles: true }))
  $('save').click()
  await tick()
  assert.deepEqual(saves[0].tags, ['新标签', '乙'])
  assert.equal(saves[0].sticky, 3)
  $('unpin').click()
  $('save').click()
  await tick()
  assert.equal(saves[1].sticky, null)
})

for (const storage of ['D1', 'R2']) test(`workerd: OAuth + ${storage} photos + GitHub publication + anonymous comments`, async t => {
  const bundle = await build({ ...options, write: false })
  let content, userId = 42, sha = 'a'.repeat(40)
  const commit = 'b'.repeat(40)
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-06-01',
    compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['DB', 'CAP_DB'], r2Buckets: storage === 'R2' ? ['IMAGES'] : [],
    bindings: { CAP_SECRET: 'c'.repeat(64), BLOG_ORIGIN: blog, GITHUB_CLIENT_ID: 'example', GITHUB_CLIENT_SECRET: 'test', GITHUB_OWNER_ID: '42', GITHUB_REPO: 'owner/repo', GITHUB_TOKEN: 'test', GITHUB_BRANCH: 'main', IP_SECRET: 'x'.repeat(32), TURNSTILE_SECRET: 'test', TURNSTILE_SITE_KEY: 'public' },
    async outboundService(request) {
      const url = new URL(request.url)
      if (url.hostname === 'challenges.cloudflare.com') return Response.json({ success: true, hostname: 'blog.example.com', action: 'comment' })
      if (url.pathname === '/login/oauth/access_token') return Response.json({ access_token: 'oauth' })
      if (url.pathname === '/user') return Response.json({ id: userId, login: 'writer' })
      if (url.pathname.endsWith('/pages.yml/runs')) return Response.json({ workflow_runs: [{ status: 'completed', conclusion: 'success' }] })
      if (url.pathname.endsWith('/contents/blog/source/_posts')) return Response.json([{ type: 'file', name: '你好-1.md' }])
      if (url.pathname.startsWith('/repos/owner/repo/contents/blog/source/_posts/') && url.pathname.endsWith('.md')) {
        if (request.method === 'DELETE') {
          assert.equal((await request.json()).sha, sha)
          return Response.json({ commit: { sha: commit } })
        }
        if (request.method === 'PUT') {
          const data = await request.json()
          if (data.branch !== 'main' || (content && data.sha !== sha)) return new Response(null, { status: 409 })
          content = data.content
          return Response.json({ content: { sha }, commit: { sha: commit } })
        }
        return Response.json({ sha, type: 'file', encoding: 'base64', content })
      }
      throw new Error('unexpected mock route')
    }
  }))
  t.after(() => mf.dispose())
  const db = await mf.getD1Database('DB')
  for (const migration of readdirSync('studio/migrations')) {
    for (const sql of readFileSync('studio/migrations/' + migration, 'utf8').split(';').filter(s => s.trim())) await db.prepare(sql).run()
  }
  let cookie = ''
  function call(path, method = 'GET', data, from = origin) {
    const raw = data instanceof Uint8Array
    return mf.dispatchFetch(origin + path, { method, redirect: 'manual', headers: {
      Origin: from, Cookie: cookie, 'CF-Connecting-IP': '203.0.113.9',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
      ...(data === undefined ? {} : { 'Content-Type': raw ? 'image/jpeg' : 'application/json' })
    }, body: raw ? data : JSON.stringify(data) })
  }
  const admin = (path, ...args) => call('/api/admin/' + path, ...args)
  assert.equal((await admin('me')).status, 401)
  assert.deepEqual(await (await call('/auth/status')).json(), { ready: true })
  assert.equal((await call('/auth/callback?code=x')).status, 403)
  const login = await call('/auth/login')
  cookie = login.headers.get('set-cookie').split(';')[0]
  const state = new URL(login.headers.get('location')).searchParams.get('state')
  const callback = '/auth/callback?code=test&state=' + state
  userId = 7
  const denied = await call(callback)
  assert.equal(denied.status, 403, await denied.text())
  userId = 42
  const session = await call(callback)
  assert.equal(session.status, 302)
  cookie = session.headers.get('set-cookie').match(/__Host-session=[^;]+/)[0]
  assert.deepEqual(await (await admin('me')).json(), { login: 'writer' })
  assert.equal((await admin('logout', 'POST', {}, blog)).status, 403)
  const id = crypto.randomUUID(), path = 'drafts/' + id
  const draft = { id, title: '你好: #1', body: '**中文**', tags: ['测试'], categories: [], description: '', version: 0 }
  const publishDay = storage === 'D1' ? '2024-02-29' : ''
  for (const sticky of [0, -1, 1.5, true, '2', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await admin(path, 'PUT', { ...draft, sticky })).status, 400)
  }
  const saved = await (await admin(path, 'PUT', { ...draft, publishDay, sticky: 3 })).json()
  assert.equal(saved.sticky, 3)
  assert.equal(saved.publishDay, publishDay)
  assert.equal(saved.version, 1, JSON.stringify(saved))
  assert.equal((await admin(path, 'PUT', draft)).status, 409)
  assert.equal((await admin(path + '?version=2', 'DELETE')).status, 409)
  for (const invalid of ['2025-02-29', '9999-12-31', '2024-13-10']) {
    assert.equal((await admin('publish', 'POST', { ...saved, publishDay: invalid })).status, 400)
  }
  const start = Date.now()
  const result = await (await admin('publish', 'POST', saved)).json()
  assert.equal(result.commit, commit, JSON.stringify(result))
  if (publishDay) {
    assert.equal(result.date.slice(0, 10), publishDay)
    assert.ok(result.url.includes('/2024/02/29/'))
  } else {
    const timestamp = Date.parse(result.date.replace(' ', 'T') + '+08:00')
    assert.ok(timestamp >= start - 1000 && timestamp <= Date.now())
  }
  assert.equal(result.slug, '你好-1')
  const listed = (await (await admin('posts')).json()).items[0]
  assert.equal(listed.title, draft.title)
  assert.deepEqual(listed.tags, draft.tags)
  assert.equal(listed.sticky, 3)
  const source = await (await admin('posts/' + result.slug)).json()
  assert.equal(source.sticky, 3)
  assert.equal(source.body.trim(), draft.body)
  assert.equal(source.title, draft.title)
  assert.equal(source.date, result.date)
  const update = await (await admin('publish', 'POST', { ...saved, ...source, sticky: undefined, publishDay: '2000-01-01' })).json()
  assert.equal(update.date, result.date)
  assert.equal((await (await admin('posts/' + result.slug)).json()).sticky, 3)
  assert.equal((await admin('publish', 'POST', { ...saved, ...source, sticky: null })).status, 200)
  assert.doesNotMatch(Buffer.from(content, 'base64').toString(), /^sticky:/m)
  assert.equal((await (await admin('status/' + commit)).json()).state, 'success')
  sha = 'c'.repeat(40)
  assert.equal((await admin('publish', 'POST', { ...saved, ...source })).status, 409)
  const remove = version => admin('posts/' + result.slug, 'DELETE', { sha: version, confirm: result.slug })
  assert.equal((await remove(source.sha)).status, 409)
  assert.equal((await remove(sha)).status, 200)
  const cleanup = body => mf.dispatchFetch(origin + '/api/admin/' + path + '?version=1', {
    method: 'DELETE', headers: { Origin: origin, Cookie: cookie }, body
  })
  assert.equal((await cleanup('not JSON')).status, 415)
  assert.equal((await cleanup(new Uint8Array(0))).status, 200)
  const image = await (await admin('images', 'POST', new Uint8Array([255,216,255,0]))).json()
  const media = new URL(image.url).pathname
  const photo = await call(media)
  assert.equal(photo.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())], [255,216,255,0])
  assert.equal((await call(media, 'HEAD')).status, 200)
  if (storage === 'D1') {
    const big = new Uint8Array(524289)
    big.set([255,216,255])
    assert.equal((await admin('images', 'POST', big)).status, 413)
    const max = await (await admin('images', 'POST', big.slice(0,-1))).json()
    assert.equal((await (await call(new URL(max.url).pathname)).arrayBuffer()).byteLength, 524288)
  }
  const endpoint = '/api/comments?path=/post/'
  const challenge = await call('/api/cap/challenge', 'POST', {}, blog)
  assert.equal(challenge.status, 200)
  assert.equal(challenge.headers.get('access-control-allow-origin'), blog)
  assert.ok((await challenge.json()).token)
  assert.equal((await call('/api/cap/redeem', 'POST', {}, blog)).status, 403)
  assert.equal((await call('/api/cap/challenge', 'POST', {})).status, 403)
  assert.equal((await (await call(endpoint, 'GET', undefined, blog)).json()).cap, true)
  assert.equal((await call(endpoint)).status, 403)
  const preflight = await call(endpoint, 'OPTIONS', undefined, blog)
  assert.equal(preflight.headers.get('access-control-allow-origin'), blog)
  const sent = await call(endpoint, 'POST', { name: '访客', body: '你好', path: '/post/', token: 'test' }, blog)
  assert.equal(sent.status, 201, await sent.text())
  assert.equal((await admin('comments/1', 'PATCH', { reply: '收到' })).status, 200)
  const list = await (await call(endpoint, 'GET', undefined, blog)).json()
  assert.equal(list.items[0].reply, '收到')
  assert.equal(list.items[0].browser, 'Chrome155')
  assert.equal(list.items[0].device, 'Windows 10')
  assert.ok(!JSON.stringify(list.items).includes('203.0.113.9'))
  const react = (id, value, ip = '203.0.113.9') => mf.dispatchFetch(origin + endpoint, {
    method: 'POST', headers: { Origin: blog, 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'react', path: '/post/', id, value })
  })
  const likeRes = await react(1, 1)
  assert.equal(likeRes.status, 201)
  assert.equal(likeRes.headers.get('access-control-allow-origin'), blog)
  assert.deepEqual(await likeRes.json(), { ok: true, reaction: 1, likes: 1, dislikes: 0 })
  const ownList = await (await call(endpoint, 'GET', undefined, blog)).json()
  assert.deepEqual([ownList.items[0].likes, ownList.items[0].dislikes, ownList.items[0].reaction], [1, 0, 1])
  const listFrom = async ip => (await mf.dispatchFetch(origin + endpoint, {
    method: 'GET', headers: { Origin: blog, 'CF-Connecting-IP': ip }
  })).json()
  assert.equal((await listFrom('203.0.113.10')).items[0].reaction, 0)
  // Same vote is idempotent; switching sides replaces the vote; cancelling clears it.
  const againRes = await react(1, 1)
  assert.equal(againRes.status, 200)
  assert.deepEqual(await againRes.json(), { ok: true, reaction: 1, likes: 1, dislikes: 0 })
  const switchRes = await react(1, -1)
  assert.equal(switchRes.status, 200)
  assert.deepEqual(await switchRes.json(), { ok: true, reaction: -1, likes: 0, dislikes: 1 })
  assert.equal((await (await call(endpoint, 'GET', undefined, blog)).json()).items[0].reaction, -1)
  const cancelRes = await react(1, 0)
  assert.equal(cancelRes.status, 200)
  assert.deepEqual(await cancelRes.json(), { ok: true, reaction: 0, likes: 0, dislikes: 0 })
  const cleared = (await (await call(endpoint, 'GET', undefined, blog)).json()).items[0]
  assert.deepEqual([cleared.likes, cleared.dislikes, cleared.reaction], [0, 0, 0])
  const relikeRes = await react(1, 1)
  assert.equal(relikeRes.status, 201)
  assert.deepEqual(await relikeRes.json(), { ok: true, reaction: 1, likes: 1, dislikes: 0 })
  const dislikeRes = await react(1, -1, '203.0.113.10')
  assert.equal(dislikeRes.status, 201)
  assert.equal((await listFrom('203.0.113.10')).items[0].reaction, -1)
  const reacted = await (await call(endpoint, 'GET', undefined, blog)).json()
  assert.deepEqual([reacted.items[0].likes, reacted.items[0].dislikes, reacted.items[0].reaction], [1, 1, 1])
  assert.ok(!JSON.stringify(reacted.items).includes('203.0.113'))
  const adminList = await (await admin('comments?status=approved')).json()
  const visitor = adminList.items.find(item => item.id === 1)
  assert.equal(visitor.ip, '203.0.113.9')
  assert.equal(visitor.legacyIp, '')
  assert.equal(visitor.browser, 'Chrome155')
  assert.equal(visitor.device, 'Windows 10')
  assert.equal((await admin('comments', 'POST', { path: '/post/', body: '欢迎' })).status, 201)
  assert.equal((await (await call(endpoint, 'GET', undefined, blog)).json()).items[0].owner, true)
  assert.equal((await admin('logout', 'POST')).status, 200)
  assert.equal((await admin('comments?status=approved')).status, 401)
})

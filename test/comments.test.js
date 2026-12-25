import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { comments } from '../studio/comments.js'

const migration = readFileSync(new URL('../studio/migrations/0002_comments.sql', import.meta.url), 'utf8')
const path = '/2026/文章/'
const publicList = `/api/comments?path=${encodeURIComponent(path)}`
const admin = '/api/admin/comments'

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(migration)
  db.exec(readFileSync(new URL('../studio/migrations/0004_owner.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0005_replies.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0006_recall.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0007_comment_meta.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0009_comment_reactions.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0012_comment_website.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../studio/migrations/0011_space.sql', import.meta.url), 'utf8'))
  t.after(() => db.close())
  const env = {
    BLOG_ORIGIN: 'https://blog.example', IP_SECRET: 'a'.repeat(32),
    TURNSTILE_SITE_KEY: 'sitekey', TURNSTILE_SECRET: 'server-secret',
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql)
        return {
          bind(...values) {
            const args = sql.includes('?1') ? [Object.fromEntries(values.map((v, i) => [i + 1, v]))] : values
            return { first: () => statement.get(...args), all: () => ({ results: statement.all(...args) }) }
          }
        }
      }
    }
  }
  const verification = { success: true, hostname: 'blog.example', action: 'comment' }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify')
    assert.equal(init.body.get('secret'), env.TURNSTILE_SECRET)
    assert.equal(init.body.get('response'), 'challenge')
    return Response.json(verification)
  })
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36'
  async function call(url, method = 'GET', payload, ip = '203.0.113.95', ua = chrome) {
    const request = new Request('https://api.example' + url, {
      method, body: JSON.stringify(payload),
      headers: { 'CF-Connecting-IP': ip, 'X-Forwarded-For': '192.0.2.9', 'User-Agent': ua }
    })
    request.cf = { region: '上海', city: '不展示' }
    const res = await comments(request, env)
    const data = await res.json()
    if (!res.ok) assert.ok(data.error)
    return { code: res.status, ...data }
  }
  const post = (fields, ip, ua) => call('/api/comments', 'POST', {
    path, name: '访客', body: '你好', token: 'challenge', ...fields
  }, ip, ua)
  return { db, env, verification, call, post }
}

test('website review defaults off, persists and cannot override other moderation', async t => {
  const { post, call } = fixture(t)
  const queue = admin + '?questions=0&status=approved'
  const change = reviewWebsite => call(admin+'/settings','PATCH',{reviewWebsite})
  assert.equal((await call(queue)).reviewWebsite,false)
  assert.equal((await post({website:'blog.example'})).status,'approved')
  assert.equal((await change('false')).code,400)
  assert.equal((await change(true)).reviewWebsite,true)
  assert.equal((await call(queue)).reviewWebsite,true)
  assert.equal((await post({website:'blog.example/a.png',reviewWebsite:false},'192.0.2.2')).status,'pending')
  assert.equal((await change(false)).reviewWebsite,false)
  assert.equal((await post({website:'blog.example/a.png'},'192.0.2.3')).status,'approved')
  assert.equal((await post({website:'blog.example',body:'https://example.com'},'192.0.2.4')).status,'pending')
  assert.equal((await call(publicList)).reviewWebsite,undefined)
})

test('website is optional, moderated, disclosed only after approval and cleared on recall', async t => {
  const { post, call, db } = fixture(t)
  await call(admin+'/settings','PATCH',{reviewWebsite:true})
  for (const website of ['javascript:alert(1)','http://localhost','https://a:b@example.org','https://127.0.0.1/',{}]) assert.equal((await post({website})).code,400)
  const recallKey='d'.repeat(64)
  const {id,status}=await post({website:'blog.example/about/',recallKey})
  assert.equal(status,'pending')
  assert.equal((await call(publicList)).items.length,0)
  assert.equal((await call(admin+'?status=pending')).items[0].website,'https://blog.example/about/')
  await call(admin+'/'+id,'PATCH',{status:'approved'})
  assert.equal((await call(publicList)).items[0].website,'https://blog.example/about/')
  await post({action:'recall',id,recallKey})
  assert.equal(db.prepare('select website from comments where id=?').get(id).website,'')
})

test('public submission ignores forged identity, exposes only IP region and joins canonical paths', async t => {
  const { db, post, call } = fixture(t)
  const result = await post({ path: encodeURI(path + 'index.html'), owner: true, reply: '伪造', location: '虚构', status: 'spam' })
  assert.deepEqual(result, { code: 201, status: 'approved' })
  const { items, siteKey } = await call(publicList)
  assert.equal(siteKey, 'sitekey')
  assert.equal(items.length, 1)
  const createdAt = new Date(items[0].createdAt).toISOString()
  assert.deepEqual(items[0], { id: 1, path, name: '访客', body: '你好', reply: '', location: '上海', browser: 'Chrome155', device: 'Windows 10', likes: 0, dislikes: 0, reaction: 0, createdAt })
  assert.ok(!JSON.stringify(items).includes('203.0.113'))
  assert.ok(!JSON.stringify(items).includes('Mozilla'))
  assert.ok(!('ip' in items[0]) && !('legacyIp' in items[0]))
  const row = db.prepare('SELECT * FROM comments').get()
  assert.equal(row.location, '上海')
  assert.equal(row.ip_hash.length, 44)
  assert.equal(row.ip, '203.0.113.95')
  assert.equal(row.browser, 'Chrome155')
  assert.equal(row.device, 'Windows 10')
  const adminItems = (await call(admin + '?status=approved')).items
  assert.equal(adminItems[0].ip, '203.0.113.95')
  assert.equal(adminItems[0].legacyIp, '')
  assert.equal(adminItems[0].browser, 'Chrome155')
  assert.equal(adminItems[0].device, 'Windows 10')
  assert.ok(!JSON.stringify(adminItems).includes('Mozilla'))
  assert.deepEqual((await call('/api/comments?path=/other')).items, [])
})

test('legacy masked-IP locations are reduced to region in public; admin sees only the old masked prefix', async t => {
  const { db, post, call } = fixture(t)
  assert.equal((await post({}, '192.0.2.1')).code, 201)
  assert.equal((await post({}, '192.0.2.2')).code, 201)
  assert.equal((await post({}, '192.0.2.3')).code, 201)
  db.exec("UPDATE comments SET ip='', browser='', device='', location='203.0.113.* · 上海' WHERE id=1")
  db.exec("UPDATE comments SET ip='', browser='', device='', location='2001:db8:0:* · 广东' WHERE id=2")
  db.exec("UPDATE comments SET ip='', browser='', device='', location='203.0.113.*' WHERE id=3")
  const { items } = await call(publicList)
  assert.deepEqual(Object.fromEntries(items.map(item => [item.id, item.location])), { 1: '上海', 2: '广东', 3: '' })
  assert.ok(items.every(item => item.browser === '' && item.device === ''))
  assert.ok(!/203\.0\.113|2001:db8|\*|Chrome/.test(JSON.stringify(items)))
  const adminItems = (await call(admin + '?status=approved')).items
  assert.deepEqual(Object.fromEntries(adminItems.map(({ id, ip, legacyIp }) => [id, { ip, legacyIp }])), {
    1: { ip: '', legacyIp: '203.0.113.*' },
    2: { ip: '', legacyIp: '2001:db8:0:*' },
    3: { ip: '', legacyIp: '203.0.113.*' }
  })
  assert.ok(adminItems.every(item => item.browser === '' && item.device === ''))
  assert.ok(!JSON.stringify(adminItems).includes('203.0.113.95'))
})

test('anonymous reactions can be cancelled or switched, keeping one choice per IP and comment', async t => {
  const { db, post, call } = fixture(t)
  assert.equal((await post({ body: '第一条' }, '192.0.2.10')).code, 201)
  assert.equal((await post({ body: '第二条' }, '192.0.2.11')).code, 201)
  const react = (id, value, ip = '198.51.100.20') => call('/api/comments', 'POST', { action: 'react', path, id, value }, ip)
  const listFrom = ip => call(publicList, 'GET', undefined, ip)
  const counts = items => Object.fromEntries(items.map(({ id, likes, dislikes, reaction }) => [id, { likes, dislikes, reaction }]))
  const rows = () => db.prepare('SELECT comment_id, ip_hash, value FROM comment_reactions ORDER BY comment_id, value').all()

  assert.deepEqual(counts((await listFrom('198.51.100.20')).items), {
    1: { likes: 0, dislikes: 0, reaction: 0 }, 2: { likes: 0, dislikes: 0, reaction: 0 }
  })
  assert.deepEqual(await react(1, 1), { code: 201, ok: true, reaction: 1, likes: 1, dislikes: 0 })
  // Replaying the same choice is idempotent and does not add a row.
  assert.deepEqual(await react(1, 1), { code: 200, ok: true, reaction: 1, likes: 1, dislikes: 0 })
  assert.equal(rows().length, 1)
  // Switching sides replaces that row instead of counting both choices.
  assert.deepEqual(await react(1, -1), { code: 200, ok: true, reaction: -1, likes: 0, dislikes: 1 })
  assert.equal(rows().length, 1)
  assert.equal(rows()[0].value, -1)
  // Cancelling removes the row; cancelling again is harmless, and a later vote inserts again.
  assert.deepEqual(await react(1, 0), { code: 200, ok: true, reaction: 0, likes: 0, dislikes: 0 })
  assert.equal(rows().length, 0)
  assert.deepEqual(await react(1, 0), { code: 200, ok: true, reaction: 0, likes: 0, dislikes: 0 })
  assert.deepEqual(await react(1, 1), { code: 201, ok: true, reaction: 1, likes: 1, dislikes: 0 })

  assert.deepEqual(await react(1, -1, '198.51.100.21'), { code: 201, ok: true, reaction: -1, likes: 1, dislikes: 1 })
  assert.deepEqual(await react(2, 1, '198.51.100.21'), { code: 201, ok: true, reaction: 1, likes: 1, dislikes: 0 })
  // A third IP can vote and then cancel without leaving a row behind.
  assert.deepEqual(await react(1, 1, '198.51.100.23'), { code: 201, ok: true, reaction: 1, likes: 2, dislikes: 1 })
  assert.deepEqual(await react(1, 0, '198.51.100.23'), { code: 200, ok: true, reaction: 0, likes: 1, dislikes: 1 })
  assert.deepEqual(counts((await listFrom('198.51.100.20')).items), {
    1: { likes: 1, dislikes: 1, reaction: 1 }, 2: { likes: 1, dislikes: 0, reaction: 0 }
  })
  assert.deepEqual(counts((await listFrom('198.51.100.21')).items), {
    1: { likes: 1, dislikes: 1, reaction: -1 }, 2: { likes: 1, dislikes: 0, reaction: 1 }
  })
  assert.deepEqual(counts((await listFrom('198.51.100.22')).items), {
    1: { likes: 1, dislikes: 1, reaction: 0 }, 2: { likes: 1, dislikes: 0, reaction: 0 }
  })
  assert.ok(!JSON.stringify((await listFrom('198.51.100.22')).items).includes('198.51.100'))
  const finalRows = rows()
  assert.deepEqual(finalRows.map(row => [row.comment_id, row.value]), [[1, -1], [1, 1], [2, 1]])
  assert.ok(finalRows.every(row => row.ip_hash.length === 44 && !row.ip_hash.includes('198.51.100')))
})

test('reactions require a visible ordinary comment and are cleaned up on delete or recall', async t => {
  const { db, post, call } = fixture(t)
  assert.equal((await post({}, '192.0.2.30')).code, 201)
  assert.equal((await post({ name: 'TR' }, '192.0.2.31')).code, 201)
  assert.equal((await post({ recallKey: 'b'.repeat(64) }, '192.0.2.32')).code, 201)
  const react = (id, value, ip = '198.51.100.40', pathName = path) => call('/api/comments', 'POST', { action: 'react', path: pathName, id, value }, ip)
  const reactionCount = id => db.prepare('SELECT count(*) AS n FROM comment_reactions WHERE comment_id=?').get(id).n

  for (const value of [2, -2, '1', '0', null, undefined]) assert.equal((await react(1, value)).code, 400)
  for (const id of [0, -1, 1.5, '1', null, undefined]) assert.equal((await react(id, 1)).code, 400)
  assert.equal((await react(999, 1)).code, 404)
  assert.equal((await react(1, 1, '198.51.100.40', '/other/')).code, 404)
  assert.equal((await react(1, 1, '198.51.100.40', '/about/questions/')).code, 400)
  assert.equal((await react(1, 1, '198.51.100.40', null)).code, 400)
  assert.equal((await react(2, 1)).code, 404)
  assert.equal((await react(1, 1, '')).code, 503)

  assert.equal((await react(1, 1)).code, 201)
  assert.equal((await react(3, 1)).code, 201)
  assert.equal(reactionCount(1), 1)
  assert.equal(reactionCount(3), 1)
  assert.equal((await call(admin + '/1', 'DELETE')).code, 200)
  assert.equal(reactionCount(1), 0)
  assert.equal(reactionCount(3), 1)
  assert.equal((await call('/api/comments', 'POST', { action: 'recall', path, id: 3, recallKey: 'b'.repeat(64) })).code, 200)
  assert.equal(reactionCount(3), 0)
  assert.deepEqual((await call(admin + '?status=approved')).items.map(item => item.id), [])
})

test('reserved nicknames queue; ordinary replies reference only approved same-page parents', async t => {
  const { post, call } = fixture(t)
  let i = 1
  const send = data => post(data, `192.0.2.${i++}`)
  assert.equal((await send({ name: 'Tree' })).status, 'approved')
  for (const name of ['TR','TR.','1TRhez','1TRhez.','1TR','1TR.','1trhez','站长','ＴＲ']) {
    assert.equal((await send({ name })).status, 'pending')
  }
  assert.equal((await send({ parentId: 2 })).code, 409)
  assert.equal((await send({ parentId: 1, path: '/other/' })).code, 409)
  assert.equal((await send({ parentId: 1 })).status, 'approved')
  assert.equal((await call(publicList)).items[0].parentName, 'Tree')
  await call(admin + '/1', 'PATCH', { status: 'spam' })
  assert.equal((await call(publicList)).items[0].excerpt, null)
})

test('recall: latest browser receipt, strict two minutes, preserved replies and cooldown', async t => {
  const { db, post, call } = fixture(t)
  const recallKey = 'a'.repeat(64)
  const recall = (id, key = recallKey) => call('/api/comments', 'POST', { action: 'recall', path, id, recallKey: key })
  const first = await post({ recallKey })
  assert.ok(first.expiresAt > Date.now())
  assert.equal((await recall(first.id, 'b'.repeat(64))).code, 409)
  db.exec('UPDATE comments SET created_ms=created_ms-31000')
  const latest = await post({ recallKey })
  assert.equal((await recall(first.id)).code, 409)
  await post({ parentId: latest.id }, '192.0.2.5')
  assert.equal((await recall(latest.id)).code, 200)
  assert.deepEqual({ ...db.prepare('SELECT location, ip, browser, device FROM comments WHERE id=?').get(latest.id) }, { location: '', ip: '', browser: '', device: '' })
  assert.equal((await recall(latest.id)).code, 409)
  assert.equal((await recall(first.id)).code, 409)
  assert.equal((await post({ recallKey })).code, 429)
  const { items } = await call(publicList)
  assert.equal(items.length, 2)
  assert.equal(items[0].parentName, null)
  assert.equal((await call(admin + '?status=spam')).items.length, 0)
  const pending = await post({ name: 'TR', recallKey }, '192.0.2.6')
  assert.equal((await recall(pending.id)).code, 200)
  const expired = await post({ recallKey }, '192.0.2.7')
  db.exec('UPDATE comments SET created_ms=created_ms-120000')
  assert.equal((await recall(expired.id)).code, 409)
})

test('moderate, reply, approve, spam and delete', async t => {
  const { post, call } = fixture(t)
  assert.equal((await post({ body: 'https://example.org', status: 'approved' })).status, 'pending')
  assert.deepEqual((await call(publicList + '&status=pending')).items, [])
  const { items } = await call(admin + '?status=pending')
  assert.equal(items.length, 1)
  assert.equal(items[0].ip, '203.0.113.95')
  assert.equal(items[0].legacyIp, '')
  assert.equal(items[0].browser, 'Chrome155')
  assert.equal(items[0].device, 'Windows 10')
  assert.ok(!('ip_hash' in items[0]))
  const patch = data => call(admin + '/1', 'PATCH', data)
  assert.equal((await patch({ reply: '回复', status: 'approved' })).code, 400)
  assert.equal((await patch({ status: 'invalid' })).code, 400)
  assert.equal((await patch({ reply: '谢谢！' })).code, 200)
  assert.equal((await patch({ status: 'approved' })).code, 200)
  assert.equal((await call(publicList)).items[0].reply, '谢谢！')
  assert.equal((await patch({ status: 'spam' })).code, 200)
  assert.deepEqual((await call(publicList)).items, [])
  assert.equal((await call(admin + '/1', 'DELETE')).code, 200)
  assert.equal((await patch({ reply: '谢谢' })).code, 404)
})

test('records readable browser and device labels without storing the raw User-Agent', async t => {
  const { db, post, call } = fixture(t)
  const cases = [
    ['198.51.100.11', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36', 'Chrome155', 'Android 14'],
    ['198.51.100.12', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'Safari18', 'iOS 18'],
    ['198.51.100.13', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0', 'Firefox132', 'Windows 10'],
    ['198.51.100.14', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0', 'Edge155', 'Windows 10'],
    ['198.51.100.15', 'Mozilla/5.0 (Linux; Android 13; 23013RK75C) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/116.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.49 Mobile Safari/537.36', '微信8', 'Android 13'],
    ['198.51.100.16', 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'Safari17', 'iPadOS 17'],
    ['198.51.100.17', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36', 'Chrome155', 'macOS 10'],
    ['198.51.100.18', '', '', ''],
    ['198.51.100.19', 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36', '三星浏览器25', 'Android 14']
  ]
  for (const [ip, ua] of cases) assert.equal((await post({}, ip, ua)).code, 201)
  const adminItems = (await call(admin + '?status=approved')).items
  assert.deepEqual(Object.fromEntries(adminItems.map(item => [item.id, [item.browser, item.device]])), Object.fromEntries(cases.map(([, , browser, device], i) => [i + 1, [browser, device]])))
  assert.ok(!JSON.stringify(adminItems).includes('Mozilla'))
  assert.ok(!JSON.stringify(adminItems).includes('AppleWebKit'))
  const rows = db.prepare('SELECT * FROM comments').all()
  assert.ok(rows.every(row => row.ip.startsWith('198.51.100.')))
  assert.ok(rows.every(row => row.browser.length < 24 && row.device.length < 24))
  const { items } = await call(publicList)
  assert.equal(items.length, cases.length)
  assert.ok(items.every(item => !('ip' in item) && !('legacyIp' in item)))
  assert.ok(!JSON.stringify(items).includes('198.51.100.'))
  const first = items.find(item => item.id === 1)
  assert.equal(first.browser, 'Chrome155')
  assert.equal(first.device, 'Android 14')
})

test('anonymous questions share verification and cooldown but never expose visitor metadata or unanswered posts', async t => {
  const { post, call, db } = fixture(t)
  const path = '/about/questions/'
  const wall = '/api/comments?path=' + path
  const queue = admin + '?questions=1'
  const ask = { path, question: true, body: '想问问', name: undefined }
  assert.equal((await post({ ...ask, token: '' })).code, 403)
  assert.equal((await post({ ...ask, parentId: 1 })).code, 400)
  assert.equal((await post({ ...ask, path: '/about/' })).code, 400)
  assert.equal((await post({ path })).code, 400)
  assert.equal((await call(admin, 'POST', { path, body: 'not a question' })).code, 400)
  assert.deepEqual(await post({ ...ask, path: path + 'index.html', name: '绝不保存', recallKey: 'a'.repeat(64),
    reply: '伪造', status: 'approved', owner: true }), { code: 201, status: 'pending' })
  const row = db.prepare('SELECT * FROM comments').get()
  assert.equal(row.ip_hash.length, 44)
  assert.equal(row.recall_hash, null)
  assert.equal(row.name, '匿名')
  for (const field of ['ip', 'browser', 'device', 'location', 'reply']) assert.equal(row[field], '')
  assert.equal((await post({ path: '/about/' })).code, 429)
  assert.equal((await post({ path: '/about/' }, '192.0.2.2')).status, 'approved')
  db.prepare(`INSERT INTO comments(path, name, body, created_ms, location, ip_hash, status, reply)
    VALUES (?, '访客', '旧留言', 1, '', '', 'approved', '旧回复')`).run(path)
  const pending = (await call(queue)).items
  const shared = { id: 1, question: true, path, body: ask.body, reply: '' }
  assert.deepEqual(pending, [{ ...shared, status: 'pending', createdAt: new Date(row.created_ms).toISOString() }])
  assert.deepEqual((await call(queue + '&status=pending')).items, pending)
  assert.deepEqual((await call(admin + '?questions=0&status=pending')).items, [])
  assert.deepEqual((await call(wall + '&status=pending&questions=1')).items, [])
  const patch = data => call(admin + '/1', 'PATCH', data)
  assert.equal((await patch({ status: 'approved' })).code, 409)
  assert.equal((await patch({ reply: ' 回答 ' })).code, 200)
  const askedOn = new Date(row.created_ms + 8 * 3600000).toISOString().slice(0, 10)
  assert.deepEqual((await call(wall)).items, [{ ...shared, reply: '回答', askedOn }])
  assert.deepEqual((await call('/api/comments?path=/about/')).items.map(i => i.id), [2])
  assert.equal((await patch({ status: 'spam' })).code, 200)
  assert.deepEqual((await call(wall)).items, [])
  assert.equal((await patch({ status: 'approved' })).code, 200)
  assert.equal((await patch({ reply: ' ' })).code, 200)
  assert.deepEqual((await call(queue)).items, pending)
  assert.deepEqual((await call(wall)).items, [])
})

test('canonical IPv6, mapped IPv4, simultaneous cooldown and hourly cap', async t => {
  const { db, call, post } = fixture(t)
  const responses = await Promise.all([post({}, '2001:db8::1'), post({}, '2001:0db8:0:0:0:0:0:1')])
  assert.deepEqual(responses.map(r => r.code).sort(), [201, 429])
  assert.equal((await call(publicList)).items[0].location, '上海')
  assert.ok(!JSON.stringify(db.prepare('SELECT location FROM comments').all()).includes('2001:'))
  assert.equal((await post({}, '::ffff:203.0.113.95')).code, 201)
  assert.equal((await post({ path: '/other/' })).code, 429)
  for (let i = 1; i <= 10; i++) {
    db.exec('UPDATE comments SET created_ms = created_ms - 31000')
    assert.equal((await post()).code, i < 10 ? 201 : 429)
  }
})

test('invalid input and Turnstile failures never publish', async t => {
  const { db, post, env, verification, call } = fixture(t)
  for (const fields of [{ path: '//x' }, { path: '/%2e%2e/post' }, { body: ' ' }, { name: 'x'.repeat(25) },
    { body: 'x'.repeat(2001) }, { body: 'https://a.com b.org www.c.com' }]) {
    assert.equal((await post(fields)).code, 400)
  }
  assert.equal((await call(publicList + '&before=-1')).code, 400)
  assert.equal((await post({ token: '' })).code, 403)
  for (const [key, value] of Object.entries({ success: false, action: 'other', hostname: 'other.example' })) {
    const saved = verification[key]
    verification[key] = value
    assert.equal((await post()).code, 403)
    verification[key] = saved
  }
  assert.equal((await post({}, '')).code, 503)
  env.IP_SECRET = ''
  assert.equal((await call(publicList)).siteKey, '')
  assert.equal((await post()).code, 503)
  assert.equal(db.prepare('SELECT count(*) n FROM comments').get().n, 0)
})

test('plain-text moderation heuristics and 30-item descending cursor pages', async t => {
  const { post, call } = fixture(t)
  assert.equal((await post({ name: '站主' }, '192.0.2.1')).status, 'pending')
  assert.equal((await post({ body: '<b>测试</b>' }, '192.0.2.2')).status, 'pending')
  for (let i = 1; i <= 31; i++) assert.equal((await post({}, `198.51.100.${i}`)).code, 201)
  for (const url of [publicList, admin + '?status=approved']) {
    const first = (await call(url)).items
    assert.equal(first.length, 30)
    assert.equal(first[0].id, 33)
    const next = (await call(url + '&before=' + first.at(-1).id)).items
    assert.deepEqual(next.map(item => item.id), [3])
  }
})

for (const page of ['about', 'questions']) for (const cap of [false, true]) test(`${page} loads only its own form (${cap ? 'Cap' : 'Turnstile'})`, async t => {
  const id = page === 'about' ? 'about-discussion' : 'anonymous-questions'
  const { window } = new JSDOM(`<div id="${id}"></div>`, { url: `https://blog.example/${page}/` })
  const { document, location } = window
  Object.defineProperty(document, 'currentScript', { value: { dataset: { api: 'https://api.example' } } })
  Object.assign(globalThis, { document, window, location })
  t.after(() => {
    window.close()
    for (const key of ['document', 'window', 'location']) delete globalThis[key]
  })
  const path = '/about/questions/'
  const sent = []
  const reads = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init.method === 'POST') {
      sent.push(JSON.parse(init.body))
      return Response.json({ status: 'pending' }, { status: 201 })
    }
    reads.push(url.searchParams.get('path'))
    if (url.searchParams.get('path') === path) return Response.json({ cap, siteKey: 'test', questions: true, items: [
      { id: 5, question: true, body: '未回答', reply: '' },
      { id: 4, question: true, body: '<img src=x>', reply: '回答一', askedOn: '2026-12-25', location: '不展示' },
      { id: 3, question: true, body: '第二问', reply: '回答二' },
      { id: 2, name: '旧留言', body: '不展示', reply: '已回复' }
    ] })
    return Response.json({ cap, siteKey: 'test', items: [{ id: 1, name: '读者', body: '普通留言' }] })
  })
  window.turnstile = {
    render(slot, options) { options.callback(slot.closest('.question-box') ? 'ask' : 'comment'); return 'widget' },
    reset() {}
  }
  const scripts = []
  t.mock.method(document.head, 'append', script => {
    scripts.push(script.src)
    script.onload()
  })
  if (cap) window.customElements.define('cap-widget', class extends window.HTMLElement { reset() {} })
  await import(`../comments.js?${page}=${cap}`)
  await new Promise(setImmediate)
  assert.deepEqual(reads, [page === 'about' ? '/about/' : path])
  assert.equal(document.querySelectorAll('form').length, 1)
  const questions = document.querySelector('.question-box')
  if (page === 'about') {
    assert.equal(questions, null)
    const ordinary = document.querySelector('#about-discussion .about-panel')
    assert.match(ordinary.textContent, /普通留言/)
    ordinary.querySelector('input').value = '读者昵称'
    const body = ordinary.querySelector('textarea')
    body.value = '想留言'
    body.dispatchEvent(new window.Event('input'))
    await new Promise(setImmediate)
    if (cap) assert.ok(ordinary.querySelector('#comment-cap'))
    assert.equal(ordinary.querySelector('button[type=submit]').disabled, false)
    return
  }
  assert.equal(questions.querySelectorAll('.question-card').length, 2)
  assert.equal(questions.querySelectorAll('.question-card time').length, 1)
  assert.equal(questions.querySelector('.question-card time').dateTime, '2026-12-25')
  assert.match(questions.textContent, /<img src=x>/)
  assert.doesNotMatch(questions.textContent, /普通留言|不展示|未回答/)
  assert.equal(questions.querySelector('img,input'), null)
  const body = questions.querySelector('textarea')
  body.value = '我想提问'
  body.dispatchEvent(new window.Event('input'))
  await new Promise(setImmediate)
  if (cap) {
    assert.equal(scripts.filter(src => src.endsWith('/cap.min.js')).length, 1)
    questions.querySelector('cap-widget').dispatchEvent(new window.CustomEvent('solve', { detail: { token: 'ask' } }))
  }
  questions.querySelector('button[type=submit]').click()
  await new Promise(setImmediate)
  assert.deepEqual(sent, [{ path, question: true, body: '我想提问', token: cap ? 'cap:ask' : 'ask' }])
  assert.match(questions.textContent, /问题已送达/)
})

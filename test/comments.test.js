import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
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
  async function call(url, method = 'GET', payload, ip = '203.0.113.95') {
    const request = new Request('https://api.example' + url, {
      method, body: JSON.stringify(payload),
      headers: { 'CF-Connecting-IP': ip, 'X-Forwarded-For': '192.0.2.9' }
    })
    request.cf = { region: '上海', city: '不展示' }
    const res = await comments(request, env)
    const data = await res.json()
    if (!res.ok) assert.ok(data.error)
    return { code: res.status, ...data }
  }
  const post = (fields, ip) => call('/api/comments', 'POST', {
    path, name: '访客', body: '你好', token: 'challenge', ...fields
  }, ip)
  return { db, env, verification, call, post }
}

test('public submission ignores forged identity, exposes only IP region and joins canonical paths', async t => {
  const { db, post, call } = fixture(t)
  const result = await post({ path: encodeURI(path + 'index.html'), owner: true, reply: '伪造', location: '虚构', status: 'spam' })
  assert.deepEqual(result, { code: 201, status: 'approved' })
  const { items, siteKey } = await call(publicList)
  assert.equal(siteKey, 'sitekey')
  assert.equal(items.length, 1)
  const createdAt = new Date(items[0].createdAt).toISOString()
  assert.deepEqual(items[0], { id: 1, path, name: '访客', body: '你好', reply: '', location: '上海', createdAt })
  assert.ok(!JSON.stringify(items).includes('203.0.113'))
  const row = db.prepare('SELECT * FROM comments').get()
  assert.equal(row.location, '上海')
  assert.equal(row.ip_hash.length, 44)
  assert.ok(!JSON.stringify(row).includes('203.0.113.95'))
  assert.deepEqual((await call('/api/comments?path=/other')).items, [])
})

test('legacy masked-IP locations are reduced to region only in public and admin responses', async t => {
  const { db, post, call } = fixture(t)
  assert.equal((await post({}, '192.0.2.1')).code, 201)
  assert.equal((await post({}, '192.0.2.2')).code, 201)
  assert.equal((await post({}, '192.0.2.3')).code, 201)
  db.exec("UPDATE comments SET location='203.0.113.* · 上海' WHERE id=1")
  db.exec("UPDATE comments SET location='2001:db8:0:* · 广东' WHERE id=2")
  db.exec("UPDATE comments SET location='203.0.113.*' WHERE id=3")
  const { items } = await call(publicList)
  assert.deepEqual(Object.fromEntries(items.map(item => [item.id, item.location])), { 1: '上海', 2: '广东', 3: '' })
  assert.ok(!/203\.0\.113|2001:db8|\*/.test(JSON.stringify(items)))
  const adminItems = (await call(admin + '?status=approved')).items
  assert.ok(!/203\.0\.113|2001:db8|\*/.test(JSON.stringify(adminItems)))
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

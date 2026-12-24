import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
import test from 'node:test'

function mount(t, payload, onPost) {
  const { window } = new JSDOM('<article id="post"></article>', { url: 'https://1trhez.github.io/2026/12/24/post/' })
  const { document, location } = window
  Object.defineProperty(document, 'currentScript', { value: { dataset: { api: 'https://example.com' } } })
  Object.assign(globalThis, { document, window, location })
  t.after(() => window.close())
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (!options.method || options.method === 'GET') {
      requests.push({ method: 'GET', url: String(url) })
      return Response.json(payload)
    }
    const body = JSON.parse(options.body)
    requests.push({ method: options.method, url: String(url), body })
    return onPost(body)
  })
  const tick = () => new Promise(resolve => setImmediate(resolve))
  const until = async check => {
    for (let i = 0; i < 40; i++) {
      await tick()
      if (check()) return
    }
    throw new Error('timed out waiting for UI update')
  }
  return { document, requests, tick, until }
}

test('anonymous reactions render counts and update once after clicking, without a verification token', async t => {
  const items = [
    { id: 7, name: '游客', body: '你好', reply: '', createdAt: '2026-12-24T00:00:00.000Z', likes: 3, dislikes: 1, reaction: 0 },
    { id: 8, owner: true, name: '1TRhez', body: '欢迎', reply: '', createdAt: '2026-12-24T00:01:00.000Z', likes: 0, dislikes: 0, reaction: -1 }
  ]
  let posted = 0
  // No siteKey/cap: comments remain visible and reactions must still be clickable.
  const { document, requests, until } = mount(t, { items }, body => {
    posted++
    assert.deepEqual(body, { action: 'react', path: '/2026/12/24/post/', id: 7, value: 1 })
    return Response.json({ ok: true, reaction: 1, likes: 4, dislikes: 1 }, { status: 201 })
  })
  await import('../comments.js?reactions-test-one')
  await until(() => document.querySelectorAll('.reader-note').length === 2)

  const first = document.querySelector('.reader-note[data-note="7"]')
  const like = first.querySelector('.reaction-like')
  const dislike = first.querySelector('.reaction-dislike')
  assert.ok(like && dislike)
  assert.equal(like.querySelector('.reaction-count').textContent, '3')
  assert.equal(dislike.querySelector('.reaction-count').textContent, '1')
  assert.equal(like.getAttribute('aria-pressed'), 'false')
  assert.equal(dislike.getAttribute('aria-pressed'), 'false')
  assert.equal(like.disabled, false)
  assert.equal(dislike.disabled, false)

  like.click()
  await until(() => like.querySelector('.reaction-count').textContent === '4')
  assert.equal(posted, 1)
  assert.equal(like.querySelector('.reaction-count').textContent, '4')
  assert.equal(dislike.querySelector('.reaction-count').textContent, '1')
  assert.equal(like.getAttribute('aria-pressed'), 'true')
  assert.ok(like.classList.contains('active-like'))
  assert.equal(like.disabled, true)
  assert.equal(dislike.disabled, true)
  like.click()
  dislike.click()
  await until(() => true)
  assert.equal(posted, 1)

  const second = document.querySelector('.reader-note[data-note="8"]')
  const secondDislike = second.querySelector('.reaction-dislike')
  assert.equal(secondDislike.getAttribute('aria-pressed'), 'true')
  assert.ok(secondDislike.classList.contains('active-dislike'))
  assert.equal(secondDislike.disabled, true)
  assert.equal(second.querySelector('.reaction-like').disabled, true)
  assert.equal(second.querySelector('.reaction-like').getAttribute('aria-pressed'), 'false')

  const reactionRequest = requests.find(request => request.method === 'POST')
  assert.deepEqual(Object.keys(reactionRequest.body).sort(), ['action', 'id', 'path', 'value'])
})

test('a conflicting reaction syncs to the server choice and explains the one-vote limit', async t => {
  const items = [
    { id: 9, name: '游客', body: '嗨', reply: '', createdAt: '2026-12-24T00:00:00.000Z', likes: 2, dislikes: 0, reaction: 0 }
  ]
  const { document, until } = mount(t, { siteKey: 'test', items }, body => {
    assert.deepEqual(body, { action: 'react', path: '/2026/12/24/post/', id: 9, value: 1 })
    return Response.json({ error: '每个 IP 对同一条评论只能点赞或点踩一次', reaction: -1, likes: 2, dislikes: 1 }, { status: 409 })
  })
  await import('../comments.js?reactions-test-two')
  await until(() => document.querySelectorAll('.reader-note').length === 1)
  const note = document.querySelector('.reader-note[data-note="9"]')
  const like = note.querySelector('.reaction-like')
  const dislike = note.querySelector('.reaction-dislike')
  like.click()
  await until(() => note.querySelector('.reaction-note').textContent.length > 0)

  assert.equal(like.querySelector('.reaction-count').textContent, '2')
  assert.equal(dislike.querySelector('.reaction-count').textContent, '1')
  assert.equal(like.getAttribute('aria-pressed'), 'false')
  assert.equal(dislike.getAttribute('aria-pressed'), 'true')
  assert.ok(dislike.classList.contains('active-dislike'))
  assert.equal(like.disabled, true)
  assert.equal(dislike.disabled, true)
  assert.match(note.querySelector('.reaction-note').textContent, /只能点赞或点踩一次/)
})

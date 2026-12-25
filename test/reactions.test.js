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

test('anonymous reactions can be toggled off or switched by clicking, without hover limit tips', async t => {
  const items = [
    { id: 7, name: '游客', body: '你好', reply: '', createdAt: '2026-12-24T00:00:00.000Z', likes: 3, dislikes: 1, reaction: 0 },
    { id: 8, owner: true, name: '1TRhez', body: '欢迎', reply: '', createdAt: '2026-12-24T00:01:00.000Z', likes: 0, dislikes: 1, reaction: -1 }
  ]
  const rows = {
    7: { likes: 3, dislikes: 1, reaction: 0 },
    8: { likes: 0, dislikes: 1, reaction: -1 }
  }
  // No siteKey/cap: comments remain visible and reactions must still be clickable.
  const { document, requests, until } = mount(t, { items }, body => {
    const row = rows[body.id]
    const before = row.reaction
    if (body.value === 0) {
      if (before === 1) row.likes -= 1
      else if (before === -1) row.dislikes -= 1
      row.reaction = 0
    } else if (before !== body.value) {
      if (before === 1) row.likes -= 1
      else if (before === -1) row.dislikes -= 1
      if (body.value === 1) row.likes += 1
      else row.dislikes += 1
      row.reaction = body.value
    }
    return Response.json({ ok: true, reaction: row.reaction, likes: row.likes, dislikes: row.dislikes },
      { status: before === 0 && body.value !== 0 ? 201 : 200 })
  })
  await import('../comments.js?reactions-test-one')
  await until(() => document.querySelectorAll('.reader-note').length === 2)

  const first = document.querySelector('.reader-note[data-note="7"]')
  const like = first.querySelector('.reaction-like')
  const dislike = first.querySelector('.reaction-dislike')
  const count = button => button.querySelector('.reaction-count').textContent
  assert.ok(like && dislike)
  assert.deepEqual([count(like), count(dislike)], ['3', '1'])
  assert.equal(like.hasAttribute('title'), false)
  assert.equal(dislike.hasAttribute('title'), false)
  assert.equal(like.getAttribute('aria-label'), '点赞，当前 3 个赞')
  assert.equal(dislike.getAttribute('aria-label'), '点踩，当前 1 个踩')
  assert.equal(like.disabled, false)
  assert.equal(dislike.disabled, false)

  like.click()
  await until(() => like.getAttribute('aria-pressed') === 'true' && count(like) === '4' && !like.disabled)
  assert.equal(count(dislike), '1')
  assert.ok(like.classList.contains('active-like'))
  assert.equal(dislike.classList.contains('active-dislike'), false)
  assert.equal(like.getAttribute('aria-label'), '取消点赞，当前 4 个赞')
  assert.equal(dislike.getAttribute('aria-label'), '点踩，当前 1 个踩')
  assert.equal(like.hasAttribute('title'), false)
  assert.equal(dislike.hasAttribute('title'), false)
  assert.equal(like.disabled, false)
  assert.equal(dislike.disabled, false)

  // Clicking the chosen reaction again removes it.
  like.click()
  await until(() => like.getAttribute('aria-pressed') === 'false' && count(like) === '3' && !like.disabled)
  assert.equal(count(dislike), '1')
  assert.equal(like.getAttribute('aria-label'), '点赞，当前 3 个赞')

  dislike.click()
  await until(() => dislike.getAttribute('aria-pressed') === 'true' && count(dislike) === '2' && !dislike.disabled)
  assert.equal(count(like), '3')
  assert.equal(like.classList.contains('active-like'), false)
  assert.equal(dislike.getAttribute('aria-label'), '取消点踩，当前 2 个踩')

  // Clicking the other choice replaces the vote instead of requiring an extra cancel click.
  like.click()
  await until(() => like.getAttribute('aria-pressed') === 'true' && count(like) === '4' && count(dislike) === '1' && !like.disabled)
  assert.equal(dislike.getAttribute('aria-pressed'), 'false')
  assert.equal(dislike.classList.contains('active-dislike'), false)
  assert.equal(like.getAttribute('aria-label'), '取消点赞，当前 4 个赞')
  assert.equal(dislike.getAttribute('aria-label'), '点踩，当前 1 个踩')

  like.click()
  await until(() => like.getAttribute('aria-pressed') === 'false' && count(like) === '3' && !like.disabled)
  assert.deepEqual(requests.filter(request => request.method === 'POST').map(({ body }) => [body.id, body.value]), [
    [7, 1], [7, 0], [7, -1], [7, 1], [7, 0]
  ])
  assert.ok(requests.filter(request => request.method === 'POST')
    .every(({ body }) => body.action === 'react' && body.path === '/2026/12/24/post/'))
  assert.equal(first.querySelector('.reaction-note').textContent, '')

  const second = document.querySelector('.reader-note[data-note="8"]')
  const secondLike = second.querySelector('.reaction-like')
  const secondDislike = second.querySelector('.reaction-dislike')
  assert.equal(secondDislike.getAttribute('aria-pressed'), 'true')
  assert.ok(secondDislike.classList.contains('active-dislike'))
  assert.equal(secondDislike.disabled, false)
  assert.equal(secondLike.disabled, false)
  assert.equal(secondLike.hasAttribute('title'), false)
  assert.equal(secondDislike.hasAttribute('title'), false)
  assert.equal(secondDislike.getAttribute('aria-label'), '取消点踩，当前 1 个踩')
  secondDislike.click()
  await until(() => secondDislike.getAttribute('aria-pressed') === 'false' && !secondDislike.disabled)
  assert.deepEqual([count(secondLike), count(secondDislike)], ['0', '0'])
  assert.equal(requests.at(-1).body.id, 8)
  assert.equal(requests.at(-1).body.value, 0)

  const reactionRequest = requests.find(request => request.method === 'POST')
  assert.deepEqual(Object.keys(reactionRequest.body).sort(), ['action', 'id', 'path', 'value'])
})

test('a failed reaction request explains the error and leaves both buttons ready to retry', async t => {
  const items = [
    { id: 9, name: '游客', body: '嗨', reply: '', createdAt: '2026-12-24T00:00:00.000Z', likes: 2, dislikes: 0, reaction: 0 }
  ]
  let attempts = 0
  const { document, until } = mount(t, { siteKey: 'test', items }, body => {
    attempts += 1
    if (attempts === 1) {
      assert.deepEqual(body, { action: 'react', path: '/2026/12/24/post/', id: 9, value: 1 })
      return Response.json({ error: '留言服务暂不可用' }, { status: 503 })
    }
    assert.deepEqual(body, { action: 'react', path: '/2026/12/24/post/', id: 9, value: -1 })
    return Response.json({ ok: true, reaction: -1, likes: 2, dislikes: 1 }, { status: 201 })
  })
  await import('../comments.js?reactions-test-two')
  await until(() => document.querySelectorAll('.reader-note').length === 1)
  const note = document.querySelector('.reader-note[data-note="9"]')
  const like = note.querySelector('.reaction-like')
  const dislike = note.querySelector('.reaction-dislike')
  const status = note.querySelector('.reaction-note')
  const count = button => button.querySelector('.reaction-count').textContent
  assert.equal(like.hasAttribute('title'), false)
  assert.equal(dislike.hasAttribute('title'), false)

  like.click()
  await until(() => status.textContent.length > 0)
  assert.match(status.textContent, /留言服务暂不可用/)
  assert.deepEqual([count(like), count(dislike)], ['2', '0'])
  assert.equal(like.getAttribute('aria-pressed'), 'false')
  assert.equal(like.disabled, false)
  assert.equal(dislike.disabled, false)

  dislike.click()
  await until(() => dislike.getAttribute('aria-pressed') === 'true' && !dislike.disabled)
  assert.equal(status.textContent, '')
  assert.equal(count(like), '2')
  assert.equal(count(dislike), '1')
  assert.equal(like.disabled, false)
  assert.equal(dislike.disabled, false)
  assert.equal(dislike.getAttribute('aria-label'), '取消点踩，当前 1 个踩')
  assert.equal(attempts, 2)
})

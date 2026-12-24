import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
import test from 'node:test'

test('reader metadata shows region, browser and device labels with icons', async t => {
  const { window } = new JSDOM('<article id="post"></article>', { url: 'https://1trhez.github.io/2026/12/24/post/' })
  const { document, location } = window
  Object.defineProperty(document, 'currentScript', { value: { dataset: { api: 'https://example.com' } } })
  Object.assign(globalThis, { document, window, location })
  t.mock.method(globalThis, 'fetch', async () => Response.json({ siteKey: 'test', items: [
    { id: 7, name: '游客', body: '你好', reply: '', location: '上海', browser: 'Chrome155', device: 'Windows 10', createdAt: '2026-12-24T00:00:00.000Z' }
  ] }))
  await import('../comments.js?comment-meta-test')
  await new Promise(setImmediate)
  const meta = document.querySelector('.reader-meta')
  assert.deepEqual([...meta.querySelectorAll('.meta-item')].map(item => item.textContent), ['IP属地：上海', 'Chrome155', 'Windows 10'])
  assert.equal(meta.querySelectorAll('.meta-icon svg').length, 3)
  assert.ok(!meta.textContent.includes('IP属地：上海.'))
  window.close()
})

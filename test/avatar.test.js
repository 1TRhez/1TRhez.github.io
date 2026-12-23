import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'
import test from 'node:test'

test('only owner posts and owner replies use the sidebar moon', async t => {
  const { window } = new JSDOM('<article id="post"></article>', { url: 'https://1trhez.github.io/' })
  const { document, location } = window
  Object.defineProperty(document, 'currentScript', { value: { dataset: { api: 'https://example.com' } } })
  Object.assign(globalThis, { document, window, location })
  t.mock.method(globalThis, 'fetch', async () => Response.json({ siteKey: 'test', items: [
    { id: 2, owner: true, name: '1TRhez', body: 'hi' },
    { id: 1, name: '游客', body: 'hello', reply: '你好' }
  ] }))
  await import('../comments.js')
  await new Promise(setImmediate)
  assert.equal(document.querySelectorAll('img.reader-icon[src="/moon.ico"]').length, 2)
  assert.equal(document.querySelector('span.reader-icon').textContent, '游')
  window.close()
})

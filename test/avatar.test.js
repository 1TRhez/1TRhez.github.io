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
    { id: 1, name: '游客', body: 'hello', reply: '你好' },
    { id: 3, name: '博客', website: 'https://blog.example/posts/', body: 'hi' },
    { id: 4, name: '图片', website: 'https://img.example/me.PNG?v=1', body: 'hi' }
  ] }))
  await import('../comments.js')
  await new Promise(setImmediate)
  assert.equal(document.querySelectorAll('img.reader-icon[src="/moon.ico"]').length, 2)
  assert.equal(document.querySelector('[data-note="1"] span.reader-icon').textContent, '游')
  assert.equal(document.querySelector('.website input').required,false)
  assert.equal(document.querySelector('a.reader-name').href,'https://blog.example/posts/')
  assert.ok(document.querySelector('img[src="https://blog.example/favicon.ico"]'))
  const photo=document.querySelector('[data-note="4"]')
  assert.equal(photo.querySelector('a.reader-name'),null)
  assert.equal(photo.querySelector('img').src,'https://img.example/me.PNG?v=1')
  photo.querySelector('img').onerror()
  assert.equal(photo.querySelector('.reader-icon').textContent,'图')
  window.close()
})

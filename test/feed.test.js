import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../blog/source/js/feed.js', import.meta.url), 'utf8')
const card = (path, date, tags, sticky = 0) => `
  <div class="recent-post-item" data-date="${date}" data-sticky="${sticky}" data-path="/${encodeURIComponent(path)}/">
    ${tags.map(tag => `<a class="article-meta__tags">${tag}</a>`).join('')}
    <span class="feed-views" hidden><span class="feed-count"></span></span>
  </div>`
const page = n => `<div id="recent-posts">
  <div class="feed-tools" hidden data-total="2" data-page="${n}" data-size="2">
    <select id="feed-order"><option>new</option><option>old</option><option disabled value="hot">hot</option><option>tag</option></select>
    <select id="feed-tag"><option value=""></option><option>B</option></select>
    <span id="feed-status"></span>
  </div>
  <div class="recent-post-items">${n === 1
    ? card('pin', 2, [], 1) + card('latest', 4, ['Z'])
    : card('middle', 3, ['A']) + card('最早', 1, ['C', 'B'])}</div>
  <nav id="pagination"></nav><button id="feed-more" hidden></button>
</div>`

function setup(t, current, fetch, api = 'https://example.org') {
  const { window } = new JSDOM(page(current), { runScripts: 'dangerously' })
  t.after(() => window.close())
  window.fetch = fetch
  const { document } = window
  const el = selector => document.querySelector(selector)
  assert.ok(el('.feed-tools').hidden)
  const entry = document.createElement('script')
  entry.dataset.api = api
  entry.textContent = script
  document.body.append(entry)
  assert.ok(!el('.feed-tools').hidden)
  const paths = () => Array.from(document.querySelectorAll('.recent-post-item'), node => decodeURIComponent(node.dataset.path))
  const change = async (selector, value) => {
    el(selector).value = value
    el(selector).dispatchEvent(new window.Event('change', { bubbles: true }))
    await setImmediate()
  }
  return { el, paths, change }
}

test('feed menus support keyboard navigation, selection, dismissal and disabled heat', async t => {
  const { el, paths } = setup(t, 1, async () => new Response(page(2)), '')
  const order = el('[aria-controls="feed-order-menu"]')
  const menu = el('#feed-order-menu')
  const doc = order.ownerDocument
  const press = key => doc.activeElement.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key, bubbles: true }))
  order.click()
  assert.equal(doc.activeElement, menu.firstChild)
  press('ArrowDown')
  press('ArrowDown')
  assert.equal(doc.activeElement, menu.lastChild)
  press('ArrowUp')
  doc.activeElement.click()
  await setImmediate()
  assert.equal(order.textContent, 'old')
  assert.equal(menu.querySelector('[aria-checked="true"]').textContent, 'old')
  assert.deepEqual(paths(), ['/pin/', '/最早/'])
  assert.equal(doc.activeElement, order)
  press('ArrowDown')
  press('Escape')
  assert.ok(menu.hidden)
  order.click()
  el('[aria-controls="feed-tag-menu"]').click()
  assert.ok(menu.hidden)
  doc.body.dispatchEvent(new doc.defaultView.Event('pointerdown', { bubbles: true }))
  assert.ok(el('#feed-tag-menu').hidden)
})

test('feed sorts across pages, honors pins, filters secondary tags and reads decoded view keys', async t => {
  const calls = []
  const { el, paths, change } = setup(t, 1, async url => {
    calls.push(url)
    return url === '/page/2/' ? new Response(page(2)) : Response.json({ views: { '/最早/': 9, '/middle/': 3 } })
  })
  await setImmediate()
  assert.deepEqual(calls, ['https://example.org/api/views'])
  assert.equal(el('.feed-count').textContent, '0 阅读')
  await change('#feed-order', 'hot')
  assert.deepEqual(paths(), ['/pin/', '/最早/'])
  assert.equal(el('.recent-post-item:last-child .feed-count').textContent, '9 阅读')
  assert.ok(el('#pagination').hidden)
  el('#feed-more').click()
  assert.deepEqual(paths(), ['/pin/', '/最早/', '/middle/', '/latest/'])
  assert.ok(el('#feed-more').hidden)
  await change('#feed-order', 'tag')
  assert.deepEqual(paths(), ['/pin/', '/middle/'])
  await change('#feed-tag', 'B')
  assert.deepEqual(paths(), ['/最早/'])
  await change('#feed-tag', '')
  await change('#feed-order', 'new')
  assert.deepEqual(paths(), ['/pin/', '/latest/'])
  await change('#feed-order', 'old')
  assert.deepEqual(paths(), ['/pin/', '/最早/'])
  assert.deepEqual(calls, ['https://example.org/api/views', '/page/2/'])
})

test('page two keeps its static navigation after failure and can retry without an API', async t => {
  let tries = 0
  const { el, paths, change } = setup(t, 2, async url => {
    assert.equal(url, '/')
    return ++tries === 1 ? new Response(null, { status: 503 }) : new Response(page(1))
  }, '')
  await change('#feed-order', 'old')
  assert.deepEqual(paths(), ['/middle/', '/最早/'])
  assert.ok(!el('#pagination').hidden)
  assert.ok(el('.feed-views').hidden)
  assert.ok(el('[value="hot"]').disabled)
  assert.equal(el('#feed-order').value, 'new')
  await change('#feed-order', 'old')
  assert.deepEqual(paths(), ['/pin/', '/最早/'])
})

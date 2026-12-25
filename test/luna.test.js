import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

const code = readFileSync(new URL('../blog/source/js/luna.js', import.meta.url), 'utf8')
const aside = '<aside id="aside-content"><div class="card-info"><div class="avatar-img"></div></div></aside>'
function mount(t, html, iso) {
  const { window } = new JSDOM(html, { url: 'https://example.org/', runScripts: 'outside-only' })
  t.after(() => window.close())
  window.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [iso])) }
  }
  window.eval(code)
  return selector => window.document.querySelector(selector)
}

test('local lunar disk tracks the 2024 eclipse and full moon; avatar reveals a keyboard-accessible link', t => {
  const eclipse = mount(t, aside, '2024-04-08T18:20:00Z')
  assert.match(eclipse('.luna-new .luna-caption').textContent, /新月照明约 0%/)
  assert.doesNotMatch(eclipse('svg path').getAttribute('d'), /NaN/)
  const full = mount(t, aside, '2024-04-23T23:49:00Z')
  assert.match(full('.luna-full .luna-caption').textContent, /满月照明约 100%/)
  const avatar = full('.avatar-img')
  const secret = full('.luna-secret')
  avatar.click()
  avatar.click()
  assert.equal(secret.hidden, true)
  avatar.dispatchEvent(new avatar.ownerDocument.defaultView.KeyboardEvent('keydown', {key:'Enter'}))
  assert.equal(secret.hidden, false)
  assert.equal(secret.pathname, '/timeline/')
})

test('anniversary and festival greetings respect local dates, dismissal and language', async t => {
  assert.match(mount(t, aside, '2027-04-18T12:00:00')('.luna-note').textContent, /1 周年/)
  assert.match(mount(t, aside, '2026-02-17T12:00:00')('.luna-note').textContent, /新春快乐/)
  const el = mount(t, aside, '2026-12-25T12:00:00')
  assert.match(el('.luna-note').textContent, /圣诞快乐/)
  el('.luna-note button').click()
  el('html').lang = 'en'
  await setImmediate()
  assert.match(el('.luna-caption').textContent, /% lit/)
  assert.equal(el('.luna-note').hidden, true)
})

test('timeline links correspond to dated source posts; lunar 404 offers home and random navigation', async t => {
  const el = mount(t, '<div id="orbit-timeline"></div><div class="type-404"><div class="error-content"></div></div>')
  const events = el('#orbit-timeline').querySelectorAll('.luna-event')
  assert.ok(events.length >= 5)
  for (const link of events) {
    const date = link.querySelector('time').dateTime
    if (date === '2026-04-18') {
      assert.equal(link.pathname + link.hash, '/changes/#v1-0-0')
      assert.match(readFileSync(new URL('../blog/source/changes/index.md', import.meta.url), 'utf8'), /id="v1-0-0">v1\.0\.0 \| 2026-04-18/)
      continue
    }
    const slug = link.pathname.split('/').at(-2)
    const post = readFileSync(new URL(`../blog/source/_posts/${slug}.md`, import.meta.url), 'utf8')
    assert.ok(post.split('---')[1].includes(date))
    assert.equal(link.pathname, `/${date.replaceAll('-', '/')}/${slug}/`)
  }
  assert.equal(el('.luna-actions a').pathname, '/')
  assert.equal(el('[data-random-post]').getAttribute('href'), '/#random-post')
  el('html').lang = 'en'
  await setImmediate()
  assert.match(el('.luna-lost').textContent, /far side/)
  assert.match(el('#orbit-timeline').textContent, /Along the way/)
})

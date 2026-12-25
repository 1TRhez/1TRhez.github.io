import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

const script = name => readFileSync(new URL(`../blog/source/js/${name}.js`, import.meta.url), 'utf8')
const hour = 3600000
async function mount(t, item, age = 2 * hour) {
  const { window } = new JSDOM(`<div id="sidebar-menus"><div class="avatar-img"></div></div>
    <aside id="aside-content"><div class="card-info"><div class="avatar-img"></div><div class="author-info-description">简介</div></div></aside>
    <main id="about-discussion"></main>`, { url:'https://example.org/about/', runScripts:'dangerously' })
  t.after(() => window.close())
  const { document } = window
  const now = Date.now()
  window.Date.now = () => now
  const requests = []
  window.fetch = async url => {
    requests.push(String(url))
    return Response.json({ items: item ? [{ updated:now - age, ...item }] : [] })
  }
  window.eval(script('luna'))
  const entry = document.createElement('script')
  entry.dataset.api = 'https://api.example.org'
  entry.textContent = script('status')
  document.body.append(entry)
  await setImmediate()
  assert.deepEqual(requests, ['https://api.example.org/api/space?kind=now&latest=1'])
  return { window, el: selector => document.querySelector(selector) }
}

test('profile and mobile drawer expand separately, not in About content, retaining lunar triple click', async t => {
  const { window, el } = await mount(t, { title:'放假啦', body:'<img src=x>', study:'物理', work:'折腾', game:'MC', music:'歌曲' })
  assert.equal(el('#about-discussion').childElementCount, 0)
  const avatar = el('.card-info .avatar-img'), panel = el('.card-info .now-details')
  const trigger = el('.card-info .now-summary button')
  assert.ok(panel.hidden)
  assert.equal(trigger.querySelector('time').textContent,'2 小时前更新了状态')
  avatar.click()
  assert.equal(trigger.getAttribute('aria-expanded'),'true')
  assert.equal(panel.querySelector('p').textContent,'<img src=x>')
  assert.equal(panel.querySelector('img'),null)
  assert.equal(panel.querySelectorAll('dd').length,4)
  avatar.click(); avatar.click()
  assert.equal(el('.luna-secret').hidden,false)
  assert.ok(panel.hidden)
  const mobile = el('#sidebar-menus .avatar-img')
  mobile.dispatchEvent(new window.KeyboardEvent('keydown',{ key:'Enter' }))
  assert.equal(el('#sidebar-menus .now-details').hidden,false)
  mobile.dispatchEvent(new window.KeyboardEvent('keydown',{ key:'Escape', bubbles:true }))
  assert.equal(el('#sidebar-menus .now-details').hidden,true)
  trigger.click()
  assert.equal(panel.hidden,false)
  el('html').lang = 'en'
  await setImmediate()
  assert.equal(trigger.querySelector('time').textContent,'Updated 2 hours ago')
  assert.equal(panel.querySelector('dt').textContent,'Learning')
  assert.equal(panel.hidden,false)
})

test('relative age crosses 24 hours and does not disappear after a month', async t => {
  const { el, window } = await mount(t, { title:'状态' }, 24 * hour - 1)
  const time = el('.now-summary time')
  assert.equal(time.textContent,'23 小时前更新了状态')
  const then = window.Date.now()
  window.Date.now = () => then + 1
  el('html').lang = 'zh-CN'
  await setImmediate()
  assert.equal(time.textContent,'1 天前更新了状态')
  window.Date.now = () => then + 31 * 24 * hour + 1
  el('html').lang = 'en'
  await setImmediate()
  assert.equal(time.textContent,'Updated 32 days ago')
})

test('no visible status: leave the original avatar and easter egg intact', async t => {
  const {el} = await mount(t, null)
  assert.equal(el('.now-summary'),null)
  assert.equal(el('#sidebar-menus .avatar-img').hasAttribute('role'),false)
  assert.equal(el('.card-info .avatar-img').getAttribute('role'),'button')
})

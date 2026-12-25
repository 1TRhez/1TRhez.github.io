import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

const script = readFileSync(new URL('../blog/source/js/reader.js', import.meta.url), 'utf8')
const path = '/2026/12/25/%E5%A4%9C/'
function setup(t, { suffix = '', history = {}, page = false } = {}) {
  const dom = new JSDOM(`<html lang="zh-CN" data-theme="light"><title>博客</title><body>
    <div id="rightside"><div id="rightside-config-hide"></div><div id="rightside-config-show"><button id="darkmode"></button></div></div>
    ${page ? '' : `<div id="post-info"><h1 class="post-title">夜</h1></div>
    <div id="post"><article id="article-container"><h2 id="章节">章节</h2><p>摘录内容</p></article><div id="post-comment"></div></div>`}</body></html>`,
  { url: `https://blog.example${page ? '/' : path}${suffix}`, pretendToBeVisual: true, runScripts: 'outside-only' })
  const { window: w } = dom
  t.after(() => w.close())
  const $ = q => w.document.querySelector(q)
  for (const [key, value] of Object.entries(history)) w.localStorage.setItem(`trhez:${key}`, JSON.stringify(value))
  const store = key => JSON.parse(w.localStorage.getItem(`trhez:${key}`))
  const dispatch = type => w.dispatchEvent(new w.Event(type))
  const clipboard = []
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: text => clipboard.push(text) } })
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true }
  w.HTMLDialogElement.prototype.close = function () { this.open = false }
  w.scrollTo = ({ top }) => { w.scrollY = top; dispatch('scroll') }
  if (!page) $('#article-container').getBoundingClientRect = () => ({ top: 176 - w.scrollY, height: 900 + w.innerHeight })
  w.matchMedia = () => ({ matches: true })
  w.eval(script)
  const click = (selector, value) => [...w.document.querySelectorAll(selector)].find(b => b.textContent === value).click()
  return { w, $, store, dispatch, click, clipboard }
}

test('bookmark, library removal, recent list and local-only links', t => {
  const { w, $, store, dispatch } = setup(t, { history: { bookmarks: [{ path: '//evil.test', title: 'bad' }] } })
  assert.equal(store('history')[0].path, path)
  const changes = []
  w.addEventListener('orbit:bookmark', e => changes.push([e.detail.path, e.detail.saved]))
  $('.reader-save').click()
  assert.equal(store('bookmarks')[0].title, '夜')
  dispatch('orbit:library')
  assert.equal($('.reader-entry a').pathname, path)
  assert.equal(w.document.querySelectorAll('.reader-entry').length, 1)
  $('.reader-entry button').click()
  assert.deepEqual(store('bookmarks'), [])
  assert.deepEqual(changes, [[path, true], [path, false]])
  assert.equal($('.reader-save').getAttribute('aria-pressed'), 'false')
})

test('reading preferences remain available on non-post pages and track EN and manual theme changes', async t => {
  const { w, $, click, store } = setup(t, { page: true })
  assert.equal($('.reader-tools'), null)
  assert.equal(store('history'), null)
  $('#reader-open').click()
  click('.reader-field button', '自动')
  assert.equal(w.document.documentElement.dataset.theme, 'dark')
  click('.reader-field button', '纸张')
  assert.ok($('html').classList.contains('reader-paper'))
  click('.reader-field button', 'A+')
  assert.equal(store('reading').size, 17)
  $('#darkmode').click()
  assert.ok(!$('html').classList.contains('reader-paper'))
  w.document.documentElement.lang = 'en'
  await setImmediate()
  assert.equal($('#reader-title').textContent, 'Reading room')
  click('.reader-tabs button', 'Recent')
  assert.equal($('.reader-empty').textContent, 'No recent posts')
})

test('position is not overwritten until resume, starts from article rather than page bounds', async t => {
  const { w, $, store, dispatch } = setup(t, { history: { progress: { [path]: 60 } } })
  dispatch('pagehide')
  assert.equal(store('progress')[path], 60)
  $('.reader-resume button').click()
  assert.equal(w.scrollY, 700)
  assert.equal($('.reader-resume'), null)
  w.scrollTo({ top: 1090 })
  await new Promise(resolve => w.requestAnimationFrame(resolve))
  dispatch('pagehide')
  assert.equal(store('progress')[path], 99)
})

test('series deep link resumes unless section hash is present', t => {
  const history = { progress: { [path]: 45 } }
  const direct = setup(t, { history, suffix: '?resume=1' })
  direct.dispatch('load')
  assert.equal(direct.w.scrollY, 550)
  const anchor = setup(t, { history, suffix: '?resume=1#section' })
  anchor.dispatch('load')
  assert.equal(anchor.w.scrollY, 0)
  assert.equal(anchor.$('.reader-resume'), null)
})

test('copy heading and selection with canonical source, emit selected text for corrections', async t => {
  const { w, $, clipboard } = setup(t)
  const url = `https://blog.example${path}#${encodeURIComponent('章节')}`
  $('.reader-anchor').click()
  assert.equal(clipboard[0], url)
  const range = w.document.createRange()
  range.selectNodeContents($('p'))
  w.Range.prototype.getBoundingClientRect = () => ({ top: 30, left: 20, width: 70, bottom: 50 })
  w.getSelection().addRange(range)
  w.document.dispatchEvent(new w.Event('selectionchange'))
  $('.reader-quote button').click()
  assert.equal(clipboard[1], `“摘录内容”\n— 夜\n${url}`)
  w.document.dispatchEvent(new w.Event('selectionchange'))
  let report
  w.addEventListener('orbit:errata', e => { report = e.detail.text })
  $('.reader-quote button:last-child').click()
  assert.equal(report, '摘录内容')
  await setImmediate()
})

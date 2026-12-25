import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { JSDOM } from 'jsdom'

test('language toggles survive sorting without changing content or form values', async t => {
  const { window } = new JSDOM(`<button id="language">EN</button>
    <div id="menus"><a class="site-page"><span> 首页</span></a></div>
    <div id="recent-posts"><div class="feed-tools"><div>
      <button class="feed-trigger" aria-label="文章排序：最新发布"><span>最新发布</span></button>
      <select id="feed-order"><option>最新发布</option></select>
    </div></div></div>
    <div id="post-meta"><div class="meta-firstline"><span class="post-meta-views"><i></i> 阅读 27</span></div><div class="meta-secondline"></div></div>
    <div id="post-comment"><div class="question-card"><b>匿名问</b><div>首页</div></div><textarea>搜索</textarea></div>`,
  { url: 'https://example.org', runScripts: 'outside-only' })
  t.after(() => window.close())
  window.eval(readFileSync(new URL('../blog/source/js/language.js', import.meta.url), 'utf8'))
  await setImmediate()
  const el = selector => window.document.querySelector(selector)
  assert.equal(el('html').lang, 'zh-CN')
  el('#language').click()
  assert.equal(el('#menus').textContent, ' Home')
  assert.equal(el('.question-card b').textContent, 'Anonymous')
  assert.equal(el('.question-card div').textContent, '首页')
  assert.equal(el('textarea').value, '搜索')
  assert.equal(el('option').textContent, '最新发布')
  assert.equal(el('.post-meta-views').textContent.trim(), '27 views')
  el('.feed-trigger span').textContent = '最早发布'
  await setImmediate()
  assert.equal(el('.feed-trigger span').textContent, 'Oldest first')
  el('#language').click()
  assert.equal(el('.feed-trigger span').textContent, '最早发布')
  assert.equal(el('#menus').textContent, ' 首页')
  assert.equal(el('.post-meta-views').textContent.trim(), '阅读 27')
})

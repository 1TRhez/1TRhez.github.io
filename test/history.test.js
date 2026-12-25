import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { history } from '../studio/history.js'
import { journal, detached, differences, markdown, setupHistory } from '../studio/public/admin/history.js'
import { parsePost } from '../studio/posts.js'

const commit = 'a'.repeat(40), parent = 'b'.repeat(40)
const env = { GITHUB_REPO: 'test/site', GITHUB_BRANCH: 'main', GITHUB_TOKEN: 'test' }
const post = { title: 'Test: # title', body: 'one\ntwo\nthree', tags: ['测试'], categories: [], date: '2026-01-02 12:00:00',
  id: crypto.randomUUID(), sha: parent, slug: 'note', version: 3, sticky: 2, series: 'test', chapter: 1 }
const get = async query => (await history(new Request(`https://example.org/api/admin/history?${query}`), env)).json()

test('Git history is read-only, restricted to posts, uses deletion parent and preserves raw Markdown', async t => {
  const raw = markdown(post)
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'GET')
    const { pathname, searchParams } = new URL(url)
    if (pathname.endsWith('/commits')) {
      assert.equal(searchParams.get('sha'), 'main')
      assert.equal(searchParams.get('path'), 'blog/source/_posts')
      return Response.json([
        { sha: commit, commit: { message: '删除文章：本人笔记', committer: { date: '2026-01-03' } }, parents: [{ sha: parent }] },
        { sha: parent, commit: { message: '无关变更' } }
      ])
    }
    assert.equal(decodeURIComponent(pathname), '/repos/test/site/contents/blog/source/_posts/本人笔记.md')
    assert.equal(searchParams.get('ref'), parent)
    return Response.json({ type: 'file', sha: commit, encoding: 'base64', content: Buffer.from(raw).toString('base64') })
  })
  const list = await get('page=1')
  assert.equal(list.items.length, 1)
  assert.equal(list.items[0].ref, parent)
  const restored = await get(`slug=本人笔记&ref=${parent}`)
  assert.equal(restored.raw, raw)
  assert.equal(restored.post.title, post.title)
  assert.equal(restored.post.sha, '')
  for (const query of ['slug=..%2Fprivate', 'slug=abc&ref=master', 'page=-1', 'slug=CON', `ref=${commit}`]) {
    await assert.rejects(get(query), { status: 400 })
  }
  await assert.rejects(history(new Request('https://example.org/api/admin/history', { method: 'POST' }), env), { status: 405 })
})

test('independent local versions survive interrupted saves, deletion and separate accounts/tabs', () => {
  const { window } = new JSDOM('', { url: 'https://example.org' })
  const setup = login => journal(login, () => window.localStorage, assert.fail)
  const a = setup('owner'), b = setup('owner'), other = setup('someone-else')
  const newer = { ...post, body: 'changed' }
  a.pending(newer)
  b.pending(post)
  assert.equal(b.pendingCount(), 2)
  a.saved(post, newer)
  assert.equal(a.list().filter(r => r.kind === 'pending').length, 2)
  b.saved(post, post)
  assert.equal(b.list().filter(r => r.kind === 'pending').length, 1)
  assert.equal(a.list().find(r => r.kind === 'pending').post.body, 'changed')
  a.manual(post)
  a.deleted(post)
  for (let i = 0; i < 40; i++) a.manual({ ...post, body: String(i) })
  assert.equal(a.list().filter(r => r.kind === 'deleted').length, 1)
  assert.ok(a.list().length <= 27)
  assert.equal(other.list().length, 0)
  other.pending(post)
  a.clear()
  assert.equal(a.list().length, 0)
  assert.equal(other.list().length, 1)
  b.enable(false)
  assert.equal(a.pending(post), false)
  assert.equal(b.list().length, 0)
  window.close()
})

test('storage denial is non-fatal, restored copy has no repository or draft association', () => {
  const warnings = []
  const denied = journal('owner', () => { throw new Error('blocked') }, message => warnings.push(message))
  assert.equal(denied.pending(post), false)
  assert.ok(warnings.length)
  const copy = detached(post)
  assert.notEqual(copy.id, post.id)
  assert.equal(copy.sha + copy.slug + copy.date + copy.updatedAt, '')
  assert.equal(copy.version, 0)
  assert.equal(copy.body, post.body)
  assert.equal(parsePost(markdown(post), 'note', parent).post.title, post.title)
  assert.equal(markdown(post).includes(parent), false)
  const diff = differences(post, { ...post, body: 'one\nchanged\nthree' })
  assert.deepEqual(diff.removed, ['two'])
  assert.deepEqual(diff.added, ['changed'])
})

test('conflict viewer and recovery use text only, without silently overwriting current work', async t => {
  const { window } = new JSDOM('<div id="editor"><div class="actions"></div><div id="conflict"></div></div>', { url: 'https://example.org' })
  const { document } = window
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')) }
  Object.assign(globalThis, { window, document, confirm: () => true })
  t.after(() => { window.close(); delete globalThis.window; delete globalThis.document; delete globalThis.confirm })
  let conflict = true, current = post, restores = 0
  const versions = setupHistory({ login:'owner', snapshot: () => current, api: async () => ({ items: [{ ...post, body: '<img src=x>' }] }),
    openDraft: data => { current = data; restores++ }, changed: () => {}, save: async () => true, run: fn => fn(), toast: () => {},
    conflict: () => conflict, saving: () => false })
  const click = name => [...document.querySelectorAll('button')].find(node => node.textContent.includes(name)).click()
  versions.changed()
  versions.conflict()
  click('对比差异')
  await new Promise(resolve => setImmediate(resolve))
  assert.match(document.querySelector('.version-diff').textContent, /<img src=x>/)
  assert.equal(document.querySelector('img'), null)
  click('关闭')
  await new Promise(resolve => setTimeout(resolve, 25))
  click('版本与恢复')
  click('Test: # title')
  click('作为比较基准')
  assert.match(document.querySelector('.versions-content').textContent, /比较基准：Test/)
  click('Test: # title')
  click('改与当前稿比较')
  click('恢复为新草稿')
  assert.equal(restores, 0)
  conflict = false
  click('恢复为新草稿')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(restores, 1)
  assert.notEqual(current.id, post.id)
  assert.equal(current.body, post.body)
})

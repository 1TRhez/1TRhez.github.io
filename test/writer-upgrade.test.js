import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { JSDOM } from 'jsdom'
import test from 'node:test'

const html = readFileSync(new URL('../studio/public/admin/index.html', import.meta.url), 'utf8')
const { window } = new JSDOM(html)
const { document } = window
// JSDOM omits modal behavior; emulate the open/close contract only.
window.HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
window.HTMLDialogElement.prototype.close ??= function () { this.open = false; this.dispatchEvent(new window.Event('close')) }
Object.assign(globalThis, { window, document, Event: window.Event })
const { renderPreview, sourceBlocks } = await import('../studio/preview.js')
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === '../vendor/preview.js' ? new URL('../studio/preview.js', import.meta.url).href : specifier, context)
} })
const { setupEditor, preview, compress } = await import('../studio/public/admin/writer.js').finally(() => hooks.deregister())
const el = selector => document.querySelector(selector)
const click = selector => el(selector).click()
const body = el('#body')
const events = []
const files = []
const notices = []
el('#fields').addEventListener('input', event => events.push(event.target.id))
setupEditor(() => ({ title: '测试', body: body.value }), message => notices.push(message), file => files.push(file))
function type(input, value) {
  input.value = value
  input.setSelectionRange(value.length, value.length)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
test.after(() => window.close())

test('writer: TeX preview uses restricted MathML, never expands HTML permissions or formats code', () => {
  const result = renderPreview('公式 $a_1$\n\n$$\n\\frac{1}{2} \\sqrt{x}\n$$\n\n`$x$`\n\n<math><mi>x</mi></math>')
  assert.equal(result.querySelectorAll('math').length, 2)
  assert.ok(result.querySelector('math msub'))
  assert.ok(result.querySelector('math[display=block] mfrac'))
  assert.ok(result.querySelector('math[display=block] msqrt'))
  assert.equal(result.querySelector('code').textContent, '$x$')
  const bad = renderPreview('$\\href{javascript:alert(1)}{x}$\n\n$\\invalid{x}$\n\n<script>0</script>')
  assert.equal(bad.querySelector('script,a,img,[href],[src],[onclick]'), null)
  assert.match(bad.textContent, /invalid/)
})

test('writer: slash navigation, table insertion and editing, live formula, mobile preview and auto-summary', () => {
  preview(false)
  type(body, '正文 https://example.com/')
  assert.ok(el('#writer-slash').hidden)
  type(body, '正文\n\n/table')
  assert.ok(!el('#writer-slash').hidden)
  body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  const cell = el('.writer-dialog input')
  type(cell, 'A|B')
  click('#writer-insert')
  assert.match(body.value, /A\\\|B/)
  click('[data-tool=table]')
  assert.equal(el('.writer-dialog[open] input').value, 'A|B')
  click('.writer-dialog[open] #writer-insert')
  type(body, '正文第一句。\n\n/formula')
  click('[data-command=formula]')
  const tex = el('.writer-dialog[open] textarea')
  type(tex, 'x^2')
  assert.ok(el('.writer-dialog[open] math msup'))
  click('.writer-dialog[open] #writer-insert')
  assert.equal(body.value, '正文第一句。\n\n$$\nx^2\n$$\n\n')
  click('#writer-summary')
  assert.equal(el('#description').value, '正文第一句。')
  assert.equal(events.at(-1), 'description')
  click('[data-mode=mobile]')
  assert.ok(el('#rendered.writer-phone math msup'))
  click('[data-mode=desktop]')
  assert.ok(!el('#rendered').classList.contains('writer-phone'))
  click('#preview')
  assert.ok(!body.hidden && !el('#fields').hidden)
  assert.deepEqual(notices, [])
})

test('writer: visual block patches preserve source, image moves notify autosave and switching drafts clears stale UI', () => {
  const source = '# 标题\n\n测试\n\n![示例](<https://example.org/p.jpg>)\n\n[x]: /link\n\n[参考][x]\n\n```js\nfoo()\n```\n'
  assert.equal(sourceBlocks(source).join(''), source)
  type(body, source)
  click('[data-mode=blocks]')
  assert.equal(body.value, source)
  click('.writer-block:nth-child(2) .block-preview')
  const field = el('.block-input:not([hidden])')
  type(field, '新的文字')
  field.select()
  click('[data-tool=bold]')
  assert.equal(body.value, source.replace('测试', '**新的文字**'))
  assert.equal(events.at(-1), 'body')
  click('.writer-block:nth-child(3) [title="上移此段"]')
  assert.match(body.value, /^# 标题\n\n!\[示例\]/)
  click('[data-mode=source]')
  assert.ok(!body.hidden)
  type(body, '/')
  preview(false)
  assert.ok(el('#writer-slash').hidden)
  assert.deepEqual(notices, [])
})

test('writer: dropped and pasted images use the shared upload handler; compression accepts a smaller bound', async () => {
  const file = new window.File(['x'], 'image.png', { type: 'image/png' })
  for (const [kind, key] of [['paste', 'clipboardData'], ['drop', 'dataTransfer']]) {
    const event = new Event(kind, { bubbles: true, cancelable: true })
    Object.defineProperty(event, key, { value: { files: [file] } })
    body.dispatchEvent(event)
    assert.ok(event.defaultPrevented)
  }
  assert.deepEqual(files, [file, file])
  await assert.rejects(compress(file, 0), /尺寸/)
  await assert.rejects(compress({ type: 'image/svg+xml' }, 480), /位图/)
})

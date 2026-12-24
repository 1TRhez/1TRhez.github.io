import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { JSDOM } from 'jsdom'
import test from 'node:test'

globalThis.window = new JSDOM('').window
const { renderPreview } = await import('../studio/preview.js')

test('preview renders the original changelog with safe timeline styles', () => {
  const source = readFileSync(new URL('../blog/source/_posts/My-First-Blog.md', import.meta.url), 'utf8')
  const fragment = renderPreview(source)
  assert.equal(fragment.querySelector('div').style.borderLeftWidth, '2px')
  assert.ok(fragment.querySelector('strong[style]').style.color)
  assert.ok(fragment.querySelector('br'))
  assert.ok(fragment.querySelector('code'))
})

test('preview keeps quoted Chinese bold, literal code, and strips active HTML', () => {
  const result = renderPreview('- 我在**“墨笺studio”**写的 `**“示例”**`\n\n<div id="tools" style="position:fixed;color:red"><script>0</script><img onerror="x()"><iframe></iframe></div>')
  assert.equal(result.querySelector('li strong').textContent, '“墨笺studio”')
  assert.equal(result.querySelector('code').textContent, '**“示例”**')
  assert.equal(result.querySelector('[id],script,iframe,[onerror]'), null)
  assert.equal(result.querySelector('div').style.position, '')
})

test('preview shows safe, non-interactive Markdown tasks and formatting', () => {
  const result = renderPreview('<u>下划线</u> ~~删除~~\n\n---\n\n- [ ] 待办\n- [x] 完成\n\n<input type="text"><input type="checkbox" checked>')
  assert.equal(result.querySelector('u').textContent, '下划线')
  assert.equal(result.querySelector('del').textContent, '删除')
  assert.ok(result.querySelector('hr'))
  assert.deepEqual([...result.querySelectorAll('li')].map(el => el.textContent), ['☐ 待办', '☑ 完成'])
  assert.equal(result.querySelector('input'), null)
})

test('writer formats selections, notifies autosave and never collapses a long draft to measure it', async t => {
  const html = readFileSync(new URL('../studio/public/admin/index.html', import.meta.url), 'utf8')
  const { window } = new JSDOM(html)
  const { document } = window
  const originalEvent = globalThis.Event, originalWindow = globalThis.window
  Object.assign(globalThis, { window, document, Event: window.Event })
  t.after(() => {
    Object.assign(globalThis, { window: originalWindow, Event: originalEvent })
    delete globalThis.document
    window.close()
  })
  // Use the preview source even on a clean checkout without generated vendor files.
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(specifier === '../vendor/preview.js' ? new URL('../studio/preview.js', import.meta.url).href : specifier, context)
  } })
  const { setupEditor } = await import('../studio/public/admin/writer.js').finally(() => hooks.deregister())
  const field = document.getElementById('body')
  let changes = 0
  document.getElementById('fields').addEventListener('input', () => changes++)
  setupEditor(() => ({ title: '', body: field.value }), assert.fail)
  const click = name => document.querySelector(`[data-tool="${name}"]`).click()
  document.getElementById('moreTools').click()
  assert.equal(document.getElementById('formats').hidden, false)
  field.value = '甲\n乙\n丙'
  field.setSelectionRange(0, 4)
  click('list')
  assert.equal(field.value, '- 甲\n- 乙\n丙')
  click('task')
  assert.equal(field.value, '- [ ] 甲\n- [ ] 乙\n丙')
  click('done')
  assert.equal(field.value, '- [x] 甲\n- [x] 乙\n丙')
  click('ordered')
  assert.equal(field.value, '1. 甲\n2. 乙\n丙')
  assert.equal(changes, 4)
  assert.equal(document.getElementById('formats').hidden, true)
  field.value = '正文'
  field.select()
  field.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'u', ctrlKey: true }))
  click('strike')
  assert.equal(field.value, '<u>~~正文~~</u>')
  field.setSelectionRange(field.value.length, field.value.length)
  click('rule')
  assert.equal(field.value, '<u>~~正文~~</u>\n\n---\n\n')

  // JSDOM has no layout: supply sizes and inspect every live height mutation.
  Object.defineProperty(window, 'CSS', { value: { supports: () => false } })
  Object.defineProperties(field, { offsetWidth: { value: 400 }, clientWidth: { value: 400 } })
  Object.defineProperty(window.HTMLTextAreaElement.prototype, 'scrollHeight', {
    get() { assert.notEqual(this, field); return this.value.split('\n').length * 30 }
  })
  field.value = '长文\n'.repeat(2000)
  field.style.height = '60032px'
  const observer = new window.MutationObserver(() => {})
  observer.observe(field, { attributes: true, attributeOldValue: true, attributeFilter: ['style'] })
  field.setRangeText('尾行\n', field.value.length, field.value.length, 'end')
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(field.style.height, '60062px')
  assert.equal(field.selectionStart, field.value.length)
  assert.ok(observer.takeRecords().every(record => record.oldValue.includes('60032px')))
  observer.disconnect()
  window.CSS.supports = () => true
  field.style.removeProperty('height')
  field.dispatchEvent(new window.Event('input', { bubbles: true }))
  assert.equal(field.style.height, '') // native content sizing needs no JS height
})

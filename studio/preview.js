import { Marked } from 'marked'
import purify from 'dompurify'
import katex from 'katex'
import cjkStrong from '../cjk-strong.cjs'

// Parse TeX before Markdown can interpret its underscores, escapes and stars.
// Keep it out of the HTML allowlist: only KaTeX's own output gets MathML tags.
const math = {
  name: 'equation', level: 'inline',
  start(src) { return src.indexOf('$') },
  tokenizer(src) {
    const m = /^\$\$([\s\S]+?)\$\$/.exec(src) || /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src)
    if (m) return { type: 'equation', raw: m[0], text: m[1], display: m[0].startsWith('$$') }
  },
  renderer(token) {
    return `<span title="${this.parser.options.mathKey}${this.parser.options.mathSlots.push(token)}"></span>`
  }
}
const mathTags = 'math mrow mo mi mn mtext mspace msup msub msubsup mfrac msqrt mroot munder mover munderover mtable mtr mtd mstyle mpadded mphantom menclose semantics'.split(' ')
const mathAttrs = 'display mathvariant stretchy symmetric fence separator form lspace rspace accent accentunder displaystyle scriptlevel columnalign rowspacing columnspacing linethickness width height depth notation'.split(' ')

// Show GFM tasks without permitting raw form controls in the admin page.
const md = new Marked({ extensions: [cjkStrong, math], renderer: {
  checkbox({ checked }) { return checked ? '☑' : '☐' }
} })
const styles = /^(?:color|background-color|border(?:-(?:top|bottom|left|right))?(?:-(?:width|style|color))?|(?:margin|padding)(?:-(?:top|bottom|left|right))?|text-align|font-weight|font-style|text-decoration)$/

export function renderPreview(source) {
  const mathSlots = [], mathKey = `eq-${crypto.randomUUID()}-`
  const fragment = purify.sanitize(md.parse(source, { mathSlots, mathKey }), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: 'div span p h1 h2 h3 h4 h5 h6 strong b i u s em del ins mark small br hr a img ul ol li pre code blockquote sub sup kbd details summary table thead tbody tfoot tr th td figure figcaption dl dt dd'.split(' '),
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'style', 'colspan', 'rowspan', 'start', 'align', 'open'],
    ALLOW_DATA_ATTR: false
  })
  for (const el of fragment.querySelectorAll('[style]')) {
    const css = el.style
    const safe = []
    for (let i = 0; i < css.length; i++) {
      const key = css.item(i), value = css.getPropertyValue(key)
      if (styles.test(key) && /^[\w#.% ,()-]+$/.test(value) && !/url\(|var\(/i.test(value)) safe.push(`${key}:${value}`)
    }
    el.setAttribute('style', safe.join(';'))
  }
  for (const slot of fragment.querySelectorAll(`span[title^="${mathKey}"]`)) {
    const token = mathSlots[Number(slot.title.slice(mathKey.length)) - 1]
    slot.removeAttribute('title')
    if (!token) continue
    try {
      if (token.text.length > 4096) throw new Error('公式过长')
      const result = katex.renderToString(token.text, {
        displayMode: token.display, output: 'mathml', trust: false, strict: 'error',
        throwOnError: true, maxExpand: 300, maxSize: 12
      })
      const clean = purify.sanitize(result, {
        RETURN_DOM_FRAGMENT: true, ALLOWED_TAGS: mathTags, ALLOWED_ATTR: mathAttrs,
        ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, FORBID_CONTENTS: ['annotation']
      })
      const formula = clean.querySelector('math')
      if (!formula) throw new Error('无效公式')
      slot.replaceWith(formula)
    } catch {
      slot.textContent = token.raw
      slot.title = '公式暂无法预览，已保留源码'
    }
  }
  return fragment
}

// Never serialize preview HTML back into a draft. In particular, Marked can
// discard link definitions and normalize whitespace. Keep every original byte.
export function sourceBlocks(source) {
  const blocks = []
  let cursor = 0
  for (const { type, raw } of md.lexer(source)) {
    if (!raw) continue
    const at = source.indexOf(raw, cursor)
    if (at < 0) return [source]
    if (at > cursor) blocks.push(source.slice(cursor, at))
    if (type === 'space' && blocks.length) blocks[blocks.length - 1] += raw
    else blocks.push(raw)
    cursor = at + raw.length
  }
  if (cursor < source.length) blocks.push(source.slice(cursor))
  return blocks.length ? blocks : ['']
}

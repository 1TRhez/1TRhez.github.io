import { Marked } from 'marked'
import purify from 'dompurify'
import cjkStrong from '../cjk-strong.cjs'

// Show GFM tasks without permitting raw form controls in the admin page.
const md = new Marked({ extensions: [cjkStrong], renderer: {
  checkbox({ checked }) { return checked ? '☑' : '☐' }
} })
const styles = /^(?:color|background-color|border(?:-(?:top|bottom|left|right))?(?:-(?:width|style|color))?|(?:margin|padding)(?:-(?:top|bottom|left|right))?|text-align|font-weight|font-style|text-decoration)$/

export function renderPreview(source) {
  const fragment = purify.sanitize(md.parse(source), {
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
  return fragment
}

/* global hexo */
'use strict'

// Older published posts predate Studio's series fields. Explicit series: '' opts out.
const lessons = ['history', 'intro', 'data-and-features', 'linear-regression']
const names = group => (group?.data || []).map(item => item.name).filter(Boolean)

hexo.extend.generator.register('orbit-series', ({ posts }) => {
  const index = []
  posts.each(post => {
    if (post.published === false || post.hidden || post.private || post.password) return
    const path = new URL(post.path, 'https://blog.invalid/')
    if (path.origin !== 'https://blog.invalid' || !/^\/\d{4}\/\d\d\/\d\d\/[^/]+\/$/.test(path.pathname)) return
    const lesson = lessons.findIndex(name => post.slug === 'machine-learning-' + name) + 1
    const inherited = lesson > 0 && post.series == null
    const series = inherited ? '从零开始学习机器学习' : typeof post.series === 'string' ? post.series.trim() : ''
    const chapter = Number.isSafeInteger(post.chapter) && post.chapter > 0 ? post.chapter : inherited ? lesson : null
    index.push({ path: path.pathname, title: post.title || post.slug, date: post.date.format('YYYY-MM-DD'),
      series, chapter, tags: names(post.tags), categories: names(post.categories) })
  })
  index.sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path))
  // External classic script works on GitHub Pages without extra build dependencies.
  return { path: 'js/series-index.js', data: `window.orbitSeriesIndex = ${JSON.stringify(index).replace(/</g, '\\u003c')};\n` }
})

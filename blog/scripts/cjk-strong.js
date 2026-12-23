const cjkStrong = require('../../cjk-strong.cjs')
hexo.extend.filter.register('marked:extensions', extensions => {
  extensions.push(cjkStrong)
  return extensions
})

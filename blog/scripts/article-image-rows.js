// Runs after Markdown/HTML render and before Butterfly's article template.
// Only rendered posts are touched; source Markdown and site chrome stay intact.
const { layoutArticleImageRows } = require('../../article-image-rows.cjs')

hexo.extend.filter.register('after_post_render', data => {
  data.content = layoutArticleImageRows(data.content)
  return data
})

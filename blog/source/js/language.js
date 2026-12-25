(() => {
  const button = document.getElementById('language')
  if (!button) return
  const key = 'trhez:language'
  let english = false
  try { english = localStorage.getItem(key) === 'en' } catch { /* private browsing */ }

  // Only translate interface labels, never articles, tag names or visitor text.
  const labels = new Map(Object.entries({
    首页:'Home', 归档:'Archives', 标签:'Tags', 分类:'Categories', 关于:'About', 项目:'Projects', 友链:'Friends',
    生活:'Life', 片刻:'Moments', 相册:'Gallery', 时间线:'Timeline', 专栏:'Series', 更新日志:'Changelog', 离线书架:'Offline shelf',
    关于我:'About me', 友情链接:'Friends', 搜索:'Search', '搜索文章…':'Search posts…', 数据加载中:'Loading…',
    文章:'Posts', 公告:'Notice', 最新文章:'Recent posts', 网站信息:'Site stats', 目录:'Contents',
    '文章数目 :':'Posts:', '本站访客数 :':'Visitors:', '本站总浏览量 :':'Page views:', '最后更新时间 :':'Last updated:',
    '关注我的GitHub~':'Follow on GitHub', '不定时更新~ 常来看看~':'New posts now and then. Stop by anytime!',
    '欢迎来到我的互联网隐秘角落':'Welcome to my corner of the web', '既是代码搬运工，也是异次元旁观者~':'Coder and observer of alternate worlds.',
    浏览文章:'Browse posts', 文章排序:'Sort posts', 按标签筛选:'Filter by tag', 最新发布:'Newest first', 最早发布:'Oldest first',
    热度优先:'Most viewed', 标签顺序:'By tag', 全部标签:'All tags', 置顶:'Pinned', 加载更多:'Load more',
    '正在加载全部文章…':'Loading posts…', '热度暂不可用':'Views unavailable', '加载失败，已保留原分页，请重试':'Could not load posts. Try again.',
    发表于:'Published', 更新于:'Updated', 上一篇:'Previous', 下一篇:'Next', 相关推荐:'Related posts',
    '文章作者:':'Author:', '文章链接:':'Permalink:', '版权声明:':'License:', '本博客所有文章除特别声明外，均采用':'Unless noted, posts are licensed under',
    '许可协议。转载请注明来源':'. Please credit', '！':'.', 阅读模式:'Reading mode', 单栏和双栏切换:'Toggle sidebar',
    日间和夜间模式切换:'Toggle light and dark mode', 回到顶部:'Back to top', 设置:'Settings', 前往评论:'Go to comments',
    详细介绍:'Details', 源码仓库:'Source code', 进入介绍页:'Learn more',
    留言区:'Comments', 留言:'Comments', 取消回复:'Cancel reply', 昵称:'Nickname', 留言内容:'Comment', '怎么称呼你？':'Your name', '写下你的想法…':'Share your thoughts…',
    '无需注册。留言将公开昵称、IP 属地（不显示具体 IP）、浏览器与设备标识和留言内容。昵称可重名，请认准「站长」标识。请勿填写隐私信息。':'No account needed. Your name, region (not your IP), browser, device and comment will be public. Look for the Author badge. Keep personal information private.',
    发送留言:'Post comment', 发送回复:'Post reply', 回复:'Reply', 站长:'Author', 撤回:'Undo', 撤回最新留言:'Undo last comment',
    '正在读取留言…':'Loading comments…', '还没有留言，来写第一条吧。':'Be the first to comment.', '留言已发布。':'Comment posted.',
    '正在发送…':'Sending…', '正在验证…':'Verifying…', '✓ 验证通过':'✓ Verified', 重试:'Retry',
    匿名提问:'Ask anonymously', 匿名问答:'Anonymous Q&A', '想问我什么？':'What would you like to ask?', '关于摄影、骑行，或是别的什么…':'Photography, cycling, or anything else…',
    '不用留名。站长回答后，问题和回答才会一起公开。请勿写入个人信息。':'No name needed. Questions are only published with an answer. Please leave out personal information.',
    问答墙:'Q&A wall', 匿名问:'Anonymous', '1TRhez 答':'1TRhez replies', 加载更多问答:'More answers', 上一条问答:'Previous answer', 下一条问答:'Next answer',
    '已回答的问题，可横向滚动':'Answered questions, scroll horizontally', '正在读取问答…':'Loading questions…', '还没有回答，来问第一个问题吧。':'No answers yet. Ask the first question!',
    '问题已送达，回答后会出现在问答墙上。':'Question sent. It will appear here when answered.'
  }))
  const months = '一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ')
  const names = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  function translate(text) {
    return labels.get(text) ?? text.replace(/^(全部文章|标签|分类) - /, (_, name) => `${labels.get(name) || 'All posts'} - `)
      .replace(/^(发表于|更新于) /, (_, name) => labels.get(name) + ' ')
      .replace(/^(文章排序|按标签筛选)：(.+)$/, (_, title, value) => `${labels.get(title)}: ${labels.get(value) || value}`)
      .replace(/^([一二三四五六七八九十]+)月 (\d{4})$/, (_, month, year) => `${names[months.indexOf(month)]} ${year}`)
      .replace(/^已显示 (\d+ \/ \d+) 篇$/, 'Showing $1 posts').replace(/^([\d,]+) 阅读$/, '$1 views')
      .replace(/^共找到 (\d+) 篇文章$/, 'Posts found: $1').replace(/^未找到符合您查询的内容：/, 'No matches for: ')
      .replace(/^阅读 ([\d,]+)$/, '$1 views').replace(/^提问日期：/, 'Asked on ')
      .replace(/^展开 (\d+) 条回复/, 'Show replies ($1)').replace(/^收起 (\d+) 条回复/, 'Hide replies ($1)')
  }
  const targets = [
    '#menus .site-page span', '#sidebar .site-page span', '.headline', '#site-title', '.article-sort-title', '.search-result-stats',
    '#rightside button:not(#language)', '#rightside a', '.search-dialog-title', '#loading-database span', '.local-search-input input',
    '#aside-content .item-headline span', '.item-name', '.card-archive-list-date', '.author-info-description', '#card-info-btn span', '.announcement_content',
    '.feed-tools', '.feed-tools [aria-label]:not(select)', '#feed-order-menu button', '#feed-tag-menu button:first-child',
    '#feed-status', '#feed-more', '.feed-count', '.article-meta-label', '.post-meta-label', '.post-meta-views', 'time[title]',
    '.post-copyright-meta', '.post-copyright-info', '.relatedPosts .headline span', '.pagination-post .info-item-1', '.proj-btn',
    '#post-comment', '#post-comment .comment-headline', '#post-comment form label', '#post-comment form small', '#post-comment [placeholder]', '#post-comment button',
    '#post-comment [role=status]', '#post-comment .load-status', '#post-comment .owner-tag', '.question-heading strong', '.question-card b', '.question-box', '.question-wall'
  ].join(',')
  // Restore the original label only if the component hasn't since replaced it.
  const originals = new WeakMap()
  function localize(node) {
    const value = node.nodeValue
    const previous = originals.get(node)
    if (!english) {
      if (previous && previous.en === value) node.nodeValue = previous.zh
      originals.delete(node)
      return
    }
    if (!value.trim() || previous?.en === value) return
    const en = value.replace(value.trim(), () => translate(value.trim()))
    if (en === value) return
    originals.set(node, { zh: value, en })
    node.nodeValue = en
  }
  function update(el) {
    // Keep select options in their source language: feed.js reuses them on every sort.
    if (el.classList.contains('feed-trigger')) {
      const select = el.parentElement.querySelector('select')
      const caption = el.querySelector('span')
      if (caption && select && (select.id === 'feed-order' || !select.value)) {
        for (const node of caption.childNodes) if (node.nodeType === Node.TEXT_NODE) localize(node)
      }
    }
    for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE) localize(node)
    for (const attr of ['title','placeholder','aria-label']) {
      const node = el.getAttributeNode(attr)
      if (node) localize(node)
    }
  }
  function refresh() {
    document.documentElement.lang = english ? 'en' : 'zh-CN'
    button.textContent = english ? '中' : 'EN'
    button.lang = english ? 'zh-CN' : 'en'
    button.title = english ? '切换至中文 / Switch to Chinese' : '切换至英文 / Switch to English'
    document.querySelectorAll(targets).forEach(update)
    window.dispatchEvent(new Event('resize'))
  }
  const observer = new MutationObserver(records => {
    for (const { target, addedNodes } of records) {
      if (target.matches('.feed-trigger span')) update(target.parentElement)
      else if (target.matches(targets)) update(target)
      for (const node of addedNodes) if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches(targets)) update(node)
        node.querySelectorAll(targets).forEach(update)
      }
    }
  })
  function apply() {
    observer.disconnect()
    refresh()
    if (english) for (const el of document.querySelectorAll('#recent-posts, #post-meta, #post-comment, #local-search-stats')) {
      observer.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] })
    }
  }
  button.addEventListener('click', () => {
    english = !english
    try { localStorage.setItem(key, english ? 'en' : 'zh-CN') } catch { /* session only */ }
    apply()
  })
  // Deferred feed and comment scripts mount after this file, before DOMContentLoaded.
  document.addEventListener('DOMContentLoaded', apply, { once: true })
})()

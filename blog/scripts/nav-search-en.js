/* global hexo */
/**
 * 把导航栏搜索按钮的文字改成英文（Search），弹窗标题保持中文。
 *
 * 为什么要这么绕：
 *   导航栏按钮和弹窗标题在主题里用的是同一个语言 key —— search.title
 *   （见 themes/hexo-theme-butterfly-dev/layout/includes/header/nav.pug:20
 *     和 .../third-party/search/local-search.pug:4）。
 *   所以改语言包 / 改 i18n 字典都会把弹窗标题一起改成英文。
 *
 * 做法：
 *   在页面渲染完成后，只在导航栏那个 #search-button 内部做一次字符串替换。
 *   主题目录不动，升级主题不会丢；想还原直接删掉这个文件即可。
 *
 * 定位方式：
 *   优先用 #search-button 的 id 定位；万一主题改版去掉 id，
 *   退回到按 class="site-page social-icon search" 定位。
 */

const BUTTON_ID = 'id="search-button"'
const BUTTON_CLASS = 'class="site-page social-icon search"'
// 按钮内部形如：<i class="fas fa-search fa-fw"></i><span> 搜索</span>
const INNER_SPAN = /(<i class="[^"]*fa-search[^"]*"><\/i>)(<span>)([^<]*)(<\/span>)/

hexo.extend.filter.register('after_render:html', function (html) {
  if (typeof html !== 'string') return html

  // 优先按 id 找；找不到再按 class 找
  let anchor = html.indexOf(BUTTON_ID)
  if (anchor === -1) anchor = html.indexOf(BUTTON_CLASS)
  if (anchor === -1) return html

  // 只在这个按钮附近的小窗口里替换，避免误伤弹窗标题
  const WINDOW = 300
  const end = Math.min(html.length, anchor + WINDOW)
  const head = html.slice(0, anchor)
  const scope = html.slice(anchor, end)
  const tail = html.slice(end)

  if (!INNER_SPAN.test(scope)) return html

  const replaced = scope.replace(INNER_SPAN, '$1$2Search$4')
  return head + replaced + tail
})

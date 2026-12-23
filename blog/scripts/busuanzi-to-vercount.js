/* global hexo */
/**
 * 把「不蒜子」的脚本地址换成 Vercount，修好侧边栏的访客数 / 访问量。
 *
 * 背景：
 *   不蒜子的脚本本身还能下载（200），但它真正取数用的接口
 *   https://busuanzi.ibruce.info/busuanzi?jsonpCallback=... 长期返回 502，
 *   于是页面上那两个数字永远是渲染时先塞进去的转圈 spinner，填不进去。
 *
 *   Vercount（https://github.com/EvanNotFound/vercount）是同一套协议的开源替代：
 *   脚本 https://events.vercount.one/js 会把数字写进「不蒜子」原本的标签 id
 *   （busuanzi_value_site_uv / busuanzi_value_site_pv / busuanzi_value_page_pv），
 *   所以主题的 pug 一行都不用改。实测这个 id 兼容是有效的。
 *   首次访问时它还会尝试把不蒜子的历史计数同步过去，所以旧数据大概率能保住。
 *
 * 为什么用过滤器而不是改主题配置：
 *   主题目录零改动，升级主题不会丢；不想要了直接删掉这个文件即可还原。
 *   （和 scripts/nav-search-en.js 是同一套路子。）
 *
 * 涉及的两处地址：
 *   themes/hexo-theme-butterfly-dev/layout/includes/additional-js.pug:55  脚本标签
 *   themes/hexo-theme-butterfly-dev/layout/includes/head/preconnect.pug:35  DNS 预连接
 * 注意：产物里它们是【协议相对】地址（以 //busuanzi.ibruce.info 开头，没有 https:），
 * 所以下面的正则把 http: / https: 都写成可选的。
 */

// 脚本路径（含前导 //，不含主机名，主机名单独换）
const OLD_SCRIPT_PATH = /(?:https?:)?\/\/busuanzi\.ibruce\.info\/busuanzi\/[^"']*\.js/gi
const NEW_SCRIPT = 'https://events.vercount.one/js'

// 兜底：任何残留的旧主机名（含 preconnect 的裸地址）
const OLD_ORIGIN = /(?:https?:)?\/\/busuanzi\.ibruce\.info/gi
const NEW_ORIGIN = 'https://events.vercount.one'

// 记录一次「替换了多少处」，避免每个页面重复刷日志
let logged = false

hexo.extend.filter.register('after_render:html', function (html) {
  if (typeof html !== 'string' || html.indexOf('busuanzi.ibruce.info') === -1) {
    return html
  }

  let total = 0

  // 1) 换脚本本体（先做，此时主机名匹配会消费掉整段路径）
  const out = html
    .replace(OLD_SCRIPT_PATH, function () {
      total++
      return NEW_SCRIPT
    })
    .replace(OLD_ORIGIN, function () {
      total++
      return NEW_ORIGIN
    })

  if (!logged && total > 0) {
    logged = true
    hexo.log.info(
      '[busuanzi-to-vercount] %d 处地址已替换为 Vercount：%s',
      total,
      NEW_SCRIPT
    )
  }

  return out
})

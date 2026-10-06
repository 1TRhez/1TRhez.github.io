/**
 * 把「破晓 Spark Harness」的介绍页原样发布到博客里
 *
 *   源站：site/（仓库根目录，站点自己的 index.html + css/ + js/ + img/）
 *   产物：public/projects/sparkharness/...
 *
 * 为什么不直接把站点放进 source/projects/sparkharness/：
 *   Hexo 8 的 asset 处理器把 source 下「扩展名有渲染器」的文件当页面处理，
 *   .html 会被套上主题布局（实测 59,967 B 的 index.html 生成出 84,226 B，
 *   站点自己的 CSS/JS 被主题的样式与脚本包围，观感与脚本行为都会被改掉）。
 *   所以这里在生成阶段逐字节复制，站点保持它原本的样子。
 *
 * 唯一的一处改动：往站点顶栏的 .nav__actions 里插一个「← 返回博客」。
 *   锚点 <div class="nav__actions"> 在站点 index.html 里原样存在，
 *   站点样式里 .nav__actions 是 display:flex; gap:8px，插进去就能对齐。
 *   颜色只用站点自己的令牌（--text-2 / --border / --surface-quiet），
 *   所以玄夜、宣纸两套配色都对。
 *
 * 介绍页更新后：把 website/ 下的 index.html、css/、js/、img/ 重新拷进 site/ 即可。
 */

const fs = require('fs');
const path = require('path');

const SITE_DIR = path.join(hexo.base_dir, 'site');
const OUT_PREFIX = 'projects/sparkharness';

// 不进博客：单文件版是派生产物，README 是站点自己的说明
const SKIP_TOP = new Set(['破晓SparkHarness-介绍页.html', 'README.md']);
const SKIP_DIRS = new Set(['node_modules', '.git']);

const BACK_LINK =
  '<a class="nav__link" href="/projects/" title="回到博客的项目列表" ' +
  'style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;margin-right:4px;' +
  'border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-2);' +
  'font-size:13.5px;white-space:nowrap;text-decoration:none;">← 返回博客</a>';

const NAV_ANCHOR = '<div class="nav__actions">';

function walk(dir, base, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = base ? base + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, rel, out);
    } else {
      if (!base && SKIP_TOP.has(entry.name)) continue;
      out.push(rel);
    }
  }
}

function injectBackLink(html) {
  if (html.indexOf('返回博客') !== -1) return { html: html, injected: false };
  const at = html.indexOf(NAV_ANCHOR);
  if (at === -1) return { html: html, injected: false };
  const end = at + NAV_ANCHOR.length;
  return { html: html.slice(0, end) + '\n      ' + BACK_LINK + html.slice(end), injected: true };
}

// 早期试过把站点放进 source/projects/sparkharness/，Hexo 会给它套主题布局并与本站点
// 抢同一个网址。这里在每次生成前先清掉那份残留，保证站点是逐字节的原始版本。
hexo.extend.filter.register('before_generate', function () {
  const stale = path.join(hexo.source_dir, 'projects', 'sparkharness');
  if (fs.existsSync(stale)) {
    fs.rmSync(stale, { recursive: true, force: true });
    hexo.log.warn('[sparkharness-site] 清掉了 site/ 之外的旧副本：%s', stale);
  }
});

hexo.extend.generator.register('sparkharness-site', function () {
  if (!fs.existsSync(SITE_DIR)) {
    hexo.log.warn('[sparkharness-site] 找不到站点目录，已跳过：%s', SITE_DIR);
    return [];
  }

  const files = [];
  walk(SITE_DIR, '', files);

  let injected = 0;
  const routes = files.map(function (rel) {
    let data = fs.readFileSync(path.join(SITE_DIR, rel));

    if (rel === 'index.html') {
      const res = injectBackLink(data.toString('utf8'));
      if (res.injected) injected++;
      else hexo.log.warn('[sparkharness-site] index.html 里没找到 %s，返回入口没插进去', NAV_ANCHOR);
      data = Buffer.from(res.html, 'utf8');
    }

    return { path: OUT_PREFIX + '/' + rel, data: data };
  });

  hexo.log.info('[sparkharness-site] 已发布 %d 个文件到 /%s/（插入 %d 处返回入口）',
    routes.length, OUT_PREFIX, injected);
  return routes;
});

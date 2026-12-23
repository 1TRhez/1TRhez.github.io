/**
 * 把站点布局 layout/*.pug 注册进主题视图表
 *
 * 为什么需要这个：Hexo 解析布局时只查主题目录
 * （node_modules/hexo/dist/theme/view.js 的 _resolveLayout → this._theme.getView），
 * 站点根目录的 layout/ 会被完全忽略。所以这里在 generate 之前，
 * 手动把站点自己的 .pug 注册成主题视图。
 *
 * ⚠️ 两个坑，都是实测踩出来的：
 *   1. setView 的 key 必须带扩展名（'project.pug'，不能是 'project'）。
 *      View 用 path.extname(this.path) 去查渲染器；不带扩展名 → ext 为空 →
 *      getRenderer('') 返回 undefined → 走 fallback 分支，把模板原文当纯文本输出
 *      （现象：页面只有一千多字节，内容就是你的 .pug 源码）。
 *   2. 模板内容要当字符串传进去，不能传 View 实例。
 *      View 构造函数的 source 是「主题目录 + layout/ + key」这个假路径（文件并不存在），
 *      它只从传进来的 data 取 _content。
 *
 * 效果：主题目录零改动，以后升级 Butterfly 直接覆盖即可。
 * 视图名若与主题同名会覆盖主题（下面会打 warn 提醒）。
 */

const fs = require('fs');
const path = require('path');

hexo.extend.filter.register('before_generate', function () {
  const ctx = (this && this.theme) ? this : hexo;
  const theme = ctx.theme;
  if (!theme || typeof theme.setView !== 'function') {
    hexo.log.warn('[site-layout] 拿不到 theme.setView，站点布局未注册');
    return;
  }

  const dir = path.join(hexo.base_dir, 'layout');
  if (!fs.existsSync(dir)) return;

  fs.readdirSync(dir)
    .filter(f => f.endsWith('.pug'))
    .forEach(function (file) {
      const name = file.replace(/\.pug$/, '');
      const existed = theme.getView(name);
      try {
        // 注意：key 用带扩展名的 file，不能用 name
        theme.setView(file, fs.readFileSync(path.join(dir, file), 'utf8'));
        hexo.log.info(
          '[site-layout] 注册 %s%s',
          file,
          existed ? '（覆盖主题同名布局）' : ''
        );
      } catch (err) {
        hexo.log.error('[site-layout] 注册 %s 失败: %s', file, err.message);
      }
    });
}, 1);

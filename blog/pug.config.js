/**
 * Pug 编译配置
 *
 * 为什么需要：hexo-renderer-pug/lib/pug.js 用 `filename: data.path` 当解析基准，
 * 而布局视图的 data.path 是主题里的「假路径」（theme/layout/<视图名>.pug，文件并不存在），
 * 于是站点布局里写相对的 `extends includes/layout.pug` 会解析失败。
 * 这里把 basedir 指到真正的主题 layout/ 目录，站点布局就能用
 * `extends /includes/layout.pug` 这种绝对写法继承主题框架。
 *
 * ⚠️ 本文件必须放在项目根目录（renderer 固定 require process.cwd()/pug.config）。
 */

const fs = require('fs');
const path = require('path');

function resolveThemeLayoutDir() {
  const root = process.cwd();

  // 首选：从 _config.yml 读 theme 名字
  const themeName = (function () {
    try {
      const yaml = require(path.join(root, 'node_modules', 'js-yaml'));
      const cfg = yaml.load(fs.readFileSync(path.join(root, '_config.yml'), 'utf8'));
      return cfg && cfg.theme;
    } catch {
      return null;
    }
  })();

  const candidates = [];
  if (themeName) candidates.push(path.join(root, 'themes', themeName, 'layout'));

  // 兜底：themes/ 下任何带 includes/layout.pug 的主题目录
  try {
    for (const name of fs.readdirSync(path.join(root, 'themes'))) {
      candidates.push(path.join(root, 'themes', name, 'layout'));
    }
  } catch {
    // 没有 themes/ 目录就算了
  }

  // 注意：butterfly 的框架文件是 layout/includes/layout.pug（在 includes/ 子目录里），
  // basedir 要指向它的上一层 layout/，模板里就能写 extends /includes/layout.pug
  return candidates.find(dir => fs.existsSync(path.join(dir, 'includes', 'layout.pug'))) || null;
}

const basedir = resolveThemeLayoutDir();

module.exports = {
  compile: basedir ? { basedir } : {}
};

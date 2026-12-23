/**
 * 个人项目页生成器
 *
 * 分工：
 *   source/_data/projects.yml          项目清单（标题、小图、简介、标签、下载按钮）
 *   source/projects/<slug>/index.md    该项目详情页的正文
 *                                      front-matter 里写 layout: project / type: project
 *
 * 本脚本负责两件事：
 *   1. before_post_render 时，把 projects.yml 里同 slug 那条的展示字段
 *      合并进详情页的 front-matter（cover/subtitle/tags/links）。
 *      —— 这样列表页和详情页共用同一份数据，不用两处重复写。
 *   2. 生成「项目列表页」/projects/
 *
 * 详情页正文交给 Markdown 文件，由 Hexo 自己渲染（有语法高亮、能用编辑器写）。
 *
 * 以后新增项目：
 *   1. 往 projects.yml 的 projects: 里加一条
 *   2. 建 source/projects/<slug>/index.md
 */

function projectList(data) {
  const raw = data && data.projects;
  return raw && Array.isArray(raw.projects) ? raw.projects : [];
}

function bySlugMap(list) {
  const map = {};
  list.forEach(function (p) { if (p && p.slug) map[p.slug] = p; });
  return map;
}

// 把清单里的展示字段并到详情页数据上（页面上已写的不覆盖）
hexo.extend.filter.register('before_post_render', function (data) {
  if (!data || data.type !== 'project') return;

  const map = bySlugMap(projectList(hexo.locals.get('data')));
  // 详情页 source 形如 projects/<slug>/index.md
  const slug = String(data.source || '').split('/')[1];
  const meta = map[slug];
  if (!meta) {
    hexo.log.warn('[projects] %s 在 projects.yml 里找不到 slug 为 %s 的条目', data.source, slug);
    return;
  }

  ['cover', 'subtitle', 'tags', 'links', 'desc'].forEach(function (key) {
    if (data[key] === undefined && meta[key] !== undefined) data[key] = meta[key];
  });
  return data;
});

hexo.extend.generator.register('projects', function (locals) {
  const list = projectList(locals.data).slice();

  // 按 date 倒序（没写 date 的排在后面），保证列表顺序稳定可控
  list.sort(function (a, b) {
    const ta = a.date ? new Date(a.date).getTime() : 0;
    const tb = b.date ? new Date(b.date).getTime() : 0;
    return tb - ta;
  });

  return [{
    path: 'projects/index.html',
    layout: ['project-index', 'page'],
    data: {
      title: '项目',
      subtitle: '自己写的东西都放在这里，点开有介绍和下载',
      type: 'projects',
      layout: 'project-index',
      projects: list
    }
  }];
});

# -*- coding: utf-8 -*-
import io
p = r'D:\11my_webiside\myBlog\.deai\revision-log-ml.md'
add = u'''
## 五、上线确认（2026-12-13 00:1x）

- 源码提交 `e5ee941`，已推 `origin/master`（b00d2fe..e5ee941）。
- 站点部署推 `main`（a341de5..20c020a），`hexo generate` 34 个文件、9 篇文章，`public/` 无 `-revised` 残留。
- 线上核对：<https://1trhez.github.io/archives/2026/12/> 显示「十二月 2026 全部文章 1」；文章页 <https://1trhez.github.io/2026/12/13/machine-learning-linear-regression/> HTTP 200，标题、九个小节、两张表格、代码块、页内目录均正常。
- 公式：页面注入 MathJax 4.1.0，`tex.inlineMath = [['$','$'], ['\\(','\\)']]`，行内 `$…$` 与行间 `$$…$$` 都在支持范围内（与既有三篇的配置一致）。
'''
with io.open(p, 'a', encoding='utf-8', newline='\n') as f:
    f.write(add)
print('ok', io.open(p, encoding='utf-8').read().count('\n'))

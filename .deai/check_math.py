# -*- coding: utf-8 -*-
import io, re, glob
# 1) 各篇文章的 mathjax 开关
for p in sorted(glob.glob(r'D:\11my_webiside\myBlog\source\_posts\*.md')):
    head = io.open(p, encoding='utf-8').read()[:400]
    m = re.search(r'^mathjax:.*$', head, re.M)
    print(p.split('\\')[-1], '->', m.group(0) if m else '(无)')

# 2) 对比两篇文章里公式在 HTML 中的形态
for slug in [r'2026\05\03\machine-learning-data-and-features', r'2026\12\13\machine-learning-linear-regression']:
    t = io.open(r'D:\11my_webiside\myBlog\public\%s\index.html' % slug, encoding='utf-8').read()
    print('\n==', slug)
    print('  含 "\\\\(" :', t.count('\\('), '  含 "\\[":', t.count('\\['), '  含 "$$":', t.count('$$'))
    i = t.find('eta')
    if i > 0:
        print('  eta 上下文:', t[max(0, i-60):i+60].replace('\n', ' '))

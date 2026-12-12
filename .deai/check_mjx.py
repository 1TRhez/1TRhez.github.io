# -*- coding: utf-8 -*-
import io, re
p = r'D:\11my_webiside\myBlog\public\2026\12\13\machine-learning-linear-regression\index.html'
t = io.open(p, encoding='utf-8').read()
i = t.find('MathJax')
print('--- MathJax 相关片段 ---')
for m in re.finditer(r'MathJax', t):
    seg = t[max(0, m.start()-120):m.start()+400]
    print(repr(seg[:520]))
    print('-' * 60)

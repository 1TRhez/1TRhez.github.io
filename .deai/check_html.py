# -*- coding: utf-8 -*-
import io, re
p = r'D:\11my_webiside\myBlog\public\2026\12\13\machine-learning-linear-regression\index.html'
t = io.open(p, encoding='utf-8').read()
print('UTF-8 解码 OK, 长度', len(t))
for k in ['曲线', '梯度下降到底在干什么', 'loss 曲线', '36322.55', '0.9732', '标准化']:
    print(('OK  ' if k in t else 'MISS'), k)
print('--- 行内公式样本 ---')
for m in list(re.finditer(r'\\\((.{0,70}?)\\\)', t))[:4]:
    print('   ', m.group(1)[:70])
print('--- 展示公式样本 ---')
for m in list(re.finditer(r'\\\[(.{0,80})', t))[:4]:
    print('   ', m.group(1)[:80])
print('--- 代码块 ---')
print('   highlight figures:', re.findall(r'<figure class="(highlight[^"]*)', t)[:4])
print('--- MathJax 引入 ---')
print('   ', re.findall(r'<script[^>]{0,120}[Mm]ath[Jj]ax[^>]{0,120}>', t)[:3])
print('   config 片段:', re.findall(r'MathJax\s*=\s*.{0,80}', t)[:2])

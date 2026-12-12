# -*- coding: utf-8 -*-
"""校验：1) 博文里贴出的代码能原样跑出文中数字；2) 「原始特征 + 学习率 0.1 也会炸」这一句是否成立。"""
import io, re
import numpy as np

md = io.open(r'D:\11my_webiside\myBlog\source\_posts\machine-learning-linear-regression.md',
             encoding='utf-8').read()
blocks = re.findall(r'```python\n(.*?)```', md, re.S)
print('python 代码块数:', len(blocks))
code = blocks[0] + '\n' + blocks[1]
code = code.replace(
    'print("换算回原始量纲 w =", np.round(w / sd, 3), "（真实值 0.8 和 30）")',
    'print("换算回原始量纲 w =", np.round(w / sd, 3), "（真实值 0.8 和 30）")\n'
    'RAW_MU, RAW_SD = mu, sd')
g = {}
exec(compile(code, 'post_block', 'exec'), g)
print('---')
# 2) 原始特征 + eta=0.1
Xtr, ytr = g['Xtr'], g['ytr']
w0 = np.zeros(2); b0 = 0.0; hist = []
for _ in range(200):
    yh = Xtr @ w0 + b0
    hist.append(float(np.mean((yh - ytr) ** 2)))
    w0 -= 0.1 * 2 / len(ytr) * Xtr.T @ (yh - ytr)
    b0 -= 0.1 * 2 / len(ytr) * np.sum(yh - ytr)
last = hist[-1]
print('原始特征 eta=0.1 : %.1f -> %s' % (hist[0], ('%.3g' % last) if np.isfinite(last) else 'inf'))

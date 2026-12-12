# -*- coding: utf-8 -*-
"""反例数字核对 v2：按正文实际排版精度比（不是 %.3g 那种粗暴截断），并打印仍在下降的证据。"""
import io, re
import numpy as np

MD = r'D:\11my_webiside\myBlog\source\_posts\machine-learning-linear-regression.md'
md = io.open(MD, encoding='utf-8').read()
blocks = re.findall(r'```python\n(.*?)```', md, re.S)
g = {}
exec(compile(blocks[0] + '\n' + blocks[1], 'b', 'exec'), g)
Xtr_s, ytr = g['Xtr_s'], g['ytr']
Xtr_raw = Xtr_s * g['sd'] + g['mu']


def run(X, eta, rounds=200, divide=True):
    w = np.zeros(X.shape[1]); b = 0.0
    h = []
    with np.errstate(all='ignore'):
        for _ in range(rounds):
            yh = X @ w + b
            h.append(float(np.mean((yh - ytr) ** 2)))
            k = eta * (2.0 / len(ytr) if divide else 1.0)
            w = w - k * (X.T @ (yh - ytr))
            b = b - k * np.sum(yh - ytr)
    return h


print('--- 正文「第 21 轮」这件事 ---')
h = run(Xtr_s, 0.1)
print('round  1 = %.2f  (正文 36322.55)' % h[0])
print('round  2 = %.2f  (正文 23239.31)' % h[1])
print('round  6 = %.2f  (正文 3935.13)' % h[5])
print('round 20 = %.2f  (正文说「第 20 轮 69.26」<-- 对照)' % h[19])
print('round 21 = %.2f  (正文数字 69.26 其实落在这一轮)' % h[20])
print('round 101 = %.2f   round 200 = %.2f  (正文 64.51)' % (h[100], h[199]))

print()
print('--- 原始特征 eta=1e-4（正文 2176.5，还在降但很慢）---')
h = run(Xtr_raw, 1e-4)
print('final = %.1f   round100 = %.1f   round150 = %.1f  还在降: %s'
      % (h[-1], h[99], h[149], h[-1] < h[149] < h[99]))

print()
print('--- 原始特征 eta=1e-3 / 0.1 ---')
for e in (1e-3, 0.1):
    print('eta=%g final = %s' % (e, run(Xtr_raw, e)[-1]))

print()
print('--- 标准化 eta=1.0 / 2.0 / 去 2n ---')
print('eta=1.0  final = %.3g' % run(Xtr_s, 1.0)[-1])
print('eta=2.0  final = %.3g' % run(Xtr_s, 2.0)[-1])
print('no2n     final = %s' % run(Xtr_s, 0.1, divide=False)[-1])

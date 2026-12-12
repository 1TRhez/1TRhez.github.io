# -*- coding: utf-8 -*-
"""为博文《从零实现一个线性回归》跑真实输出，草稿里的数字全部来自这里。
纯 numpy + 固定种子，可复现。"""
import numpy as np

rng = np.random.default_rng(42)
n = 200
area = rng.normal(90, 20, n)          # 面积，量级 10^1~10^2
rooms = rng.integers(1, 6, n).astype(float)  # 房间数，量级 10^0
noise = rng.normal(0, 8, n)
price = 0.8 * area + 30.0 * rooms + 20.0 + noise

X = np.column_stack([area, rooms])
y = price
idx = np.arange(n)
rng.shuffle(idx)
cut = int(n * 0.8)
tr, te = idx[:cut], idx[cut:]
Xtr, ytr, Xte, yte = X[tr], y[tr], X[te], y[te]

print('n_train/n_test = %d/%d' % (len(tr), len(te)))
print('area 范围 %.1f~%.1f, rooms %.0f~%.0f' % (area.min(), area.max(), rooms.min(), rooms.max()))


def gd(Xa, ya, lr, epochs):
    w = np.zeros(Xa.shape[1]); b = 0.0; m = len(ya); hist = []
    for _ in range(epochs):
        yh = Xa @ w + b
        hist.append(float(np.mean((yh - ya) ** 2)))
        w -= lr * 2 / m * Xa.T @ (yh - ya)
        b -= lr * 2 / m * np.sum(yh - ya)
    return w, b, hist


def r2(ya, yh):
    return 1 - np.sum((ya - yh) ** 2) / np.sum((ya - ya.mean()) ** 2)


# 1) 不标准化，直接用原量纲
for lr in (1e-4, 1e-3):
    w, b, h = gd(Xtr, ytr, lr, 200)
    print('原始特征 eta=%g : loss %.1f -> %.1f' % (lr, h[0], h[-1]))

# 2) 标准化后再跑
mu, sd = Xtr.mean(0), Xtr.std(0)
Xtr_s = (Xtr - mu) / sd
Xte_s = (Xte - mu) / sd
w, b, h = gd(Xtr_s, ytr, 0.1, 200)
print('标准化 eta=0.1 : loss %.1f -> %.3f' % (h[0], h[-1]))
print('   w =', np.round(w, 3), ' b =', round(b, 3))
print('   R2(test) =', round(r2(yte, Xte_s @ w + b), 4))
print('   loss 曲线采样:', [round(h[i], 2) for i in (0, 1, 5, 20, 100, 199)])

# 3) 闭式解对照
A = np.column_stack([Xtr_s, np.ones(len(tr))])
coef, *_ = np.linalg.lstsq(A, ytr, rcond=None)
print('闭式解 w =', np.round(coef[:2], 3), ' b =', round(coef[2], 3))

# 4) 学习率过大
for eta in (1.0, 2.0):
    w2, b2, h2 = gd(Xtr_s, ytr, eta, 200)
    print('eta=%s : loss %.3g -> %s' % (eta, h2[0], ('%.3g' % h2[-1])))

# 5) 忘了除以 n（梯度放大 200 倍）
w3 = np.zeros(2); b3 = 0.0; hist3 = []
for _ in range(200):
    yh = Xtr_s @ w3 + b3
    hist3.append(float(np.mean((yh - ytr) ** 2)))
    w3 -= 0.1 * 2 * Xtr_s.T @ (yh - ytr)
    b3 -= 0.1 * 2 * np.sum(yh - ytr)
print('漏除 n : loss %.3g -> %s' % (hist3[0], '%.3g' % hist3[-1]))

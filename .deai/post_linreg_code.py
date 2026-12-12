# -*- coding: utf-8 -*-
"""博文《手写线性回归》里将原样贴出的代码。跑它，输出直接进正文。"""
import numpy as np

# 1. 造数据：price = 0.8 * area + 30 * rooms + 20 + 噪声
rng = np.random.default_rng(42)
n = 200
area = rng.normal(90, 20, n)
rooms = rng.integers(1, 6, n).astype(float)
price = 0.8 * area + 30.0 * rooms + 20.0 + rng.normal(0, 8, n)

X = np.column_stack([area, rooms])
y = price

# 2. 划分训练集 / 测试集（8 : 2）
idx = rng.permutation(n)
cut = int(n * 0.8)
tr, te = idx[:cut], idx[cut:]
Xtr, ytr, Xte, yte = X[tr], y[tr], X[te], y[te]

# 3. 标准化：均值和标准差只从训练集算
mu, sd = Xtr.mean(axis=0), Xtr.std(axis=0)
Xtr_s = (Xtr - mu) / sd
Xte_s = (Xte - mu) / sd


def r2(y_true, y_pred):
    ss_res = np.sum((y_true - y_pred) ** 2)
    ss_tot = np.sum((y_true - y_true.mean()) ** 2)
    return 1 - ss_res / ss_tot


# 4. 梯度下降，200 轮
w = np.zeros(Xtr_s.shape[1])
b = 0.0
lr = 0.1
hist = []
for epoch in range(200):
    y_hat = Xtr_s @ w + b
    hist.append(np.mean((y_hat - ytr) ** 2))
    w -= lr * 2 / len(ytr) * Xtr_s.T @ (y_hat - ytr)
    b -= lr * 2 / len(ytr) * np.sum(y_hat - ytr)

print("训练集:", len(ytr), "条   测试集:", len(yte), "条")
print("mu =", np.round(mu, 3), "  sd =", np.round(sd, 3))
print("w =", np.round(w, 3), "  b =", round(b, 3))
print("loss 曲线:", [round(float(hist[i]), 2) for i in (0, 1, 5, 20, 100, 199)])
print("测试集 R2 =", round(r2(yte, Xte_s @ w + b), 4))
print("换算回原始量纲 w =", np.round(w / sd, 3), "（真实值 0.8 和 30）")

# 5. 闭式解对照
A = np.column_stack([Xtr_s, np.ones(len(tr))])
coef, *_ = np.linalg.lstsq(A, ytr, rcond=None)
print("闭式解 w =", np.round(coef[:2], 3), "  b =", round(coef[2], 3))

# 6. 反例：不标准化 / 学习率过大 / 漏除 n
for eta in (1e-4, 1e-3):
    w0, b0, h0 = np.zeros(2), 0.0, []
    for _ in range(200):
        yh = Xtr @ w0 + b0
        h0.append(float(np.mean((yh - ytr) ** 2)))
        w0 -= eta * 2 / len(ytr) * Xtr.T @ (yh - ytr)
        b0 -= eta * 2 / len(ytr) * np.sum(yh - ytr)
    print("不标准化 eta=%g : %.1f -> %s" % (eta, h0[0], ("%.1f" % h0[-1]) if np.isfinite(h0[-1]) else "inf"))

for eta in (1.0, 2.0):
    w0, b0, h0 = np.zeros(2), 0.0, []
    for _ in range(200):
        yh = Xtr_s @ w0 + b0
        h0.append(float(np.mean((yh - ytr) ** 2)))
        w0 -= eta * 2 / len(ytr) * Xtr_s.T @ (yh - ytr)
        b0 -= eta * 2 / len(ytr) * np.sum(yh - ytr)
    print("标准化 eta=%s : %.1f -> %s" % (eta, h0[0], ("%.3g" % h0[-1]) if np.isfinite(h0[-1]) else "inf"))

---
title: 手写线性回归：梯度下降到底在干什么
date: 2026-12-13 00:20:00
tags:
    - AI
    - 科技
    - 机器学习
mathjax: true
categories: 技术笔记
---

# 手写线性回归：梯度下降到底在干什么

前三篇讲的是概念、历史，还有数据该怎么收拾。这一篇开始动笔：不用 sklearn，用 numpy 把一个线性回归从头写出来。

`model.fit(X, y)` 一行就能跑，但学习率该设多少、为什么必须先标准化、loss 不降是哪儿坏了——这些问题手写一遍才有感觉。

---

## 一、先把问题写成一行

有 $n$ 条样本，每条 $d$ 个特征。把它们摞成矩阵 $X$（$n \times d$），标签摞成向量 $y$，线性回归就是找一个 $w$ 和一个 $b$，让

$$
\hat{y} = Xw + b
$$

尽量接近 $y$。“线性回归”这个名字听着像统计课，其实内容就这一行。

---

## 二、损失函数：为什么用平方

怎么算“接近”？最常用的是均方误差（MSE）：

$$
L(w, b) = \frac{1}{n} \sum_{i=1}^{n} (\hat{y}_i - y_i)^2
$$

用平方而不是绝对值，有两个原因：平方处处可导，写梯度不用分类讨论；而且误差越大惩罚越重，模型会优先去修那些偏得最离谱的样本。

---

## 三、梯度：其实只有两行

把 $L$ 对 $w$ 和 $b$ 分别求偏导，链式法则一层就够：

$$
\frac{\partial L}{\partial w} = \frac{2}{n} X^\top (\hat{y} - y), \qquad
\frac{\partial L}{\partial b} = \frac{2}{n} \sum_{i=1}^{n} (\hat{y}_i - y_i)
$$

梯度指的方向是“loss 涨得最快的地方”，所以参数要往反方向走：

$$
w \leftarrow w - \eta \frac{\partial L}{\partial w}, \qquad
b \leftarrow b - \eta \frac{\partial L}{\partial b}
$$

$\eta$ 就是学习率。所谓“训练”，重复这两行而已。没有神秘的地方。

---

## 四、先造一份数据

真实数据集不可控，先自己造一份，答案已知才好对账。假设规律是：

$$
\text{price} = 0.8 \times \text{area} + 30 \times \text{rooms} + 20 + \text{噪声}
$$

面积取 90 平左右，房间数 1 到 5 间，噪声用标准差 8。按这四个数算下来，一条样本的价格大体在一百八十万上下。

```python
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
```

---

## 五、训练循环

```python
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
```

跑出来的结果：

```
训练集: 160 条   测试集: 40 条
mu = [89.647  3.05 ]   sd = [17.437  1.54 ]
w = [13.565 47.615]   b = 183.634
loss 曲线: [36322.55, 23239.31, 3935.13, 69.26, 64.51, 64.51]
测试集 R2 = 0.9732
换算回原始量纲 w = [ 0.778 30.913] （真实值 0.8 和 30）
```

loss 从 36322 掉到 64.5，测试集 R² 0.9732。把标准化系数除以标准差换回原始量纲，得到 0.778 和 30.913——和造数据用的 0.8、30 对得上（差的那点来自噪声，样本只有 160 条）。

注意 loss 到第 21 轮就已经是 69.26，后面一百八十轮一共只挪了不到 5。梯度下降不是匀速的，靠近最优点时步子会自然变小。

---

## 六、为什么必须先标准化

把上面那段代码里的标准化去掉，直接用原始面积和房间数，学习率还是 0.1 的话，200 轮后 loss 是 `inf`，再往下跑就全是 `nan`。同一份数据、几组不同的学习率，200 轮跑完的结果是这样：

| 特征 | 学习率 | 200 轮后的 loss |
|:--- |:--- |:--- |
| 原始（面积 ~90，房间 ~3） | 1e-4 | 2176.5，还在降，但很慢 |
| 原始 | 1e-3 | inf |
| 标准化后 | 0.1 | 64.51 |

原因不难想：面积的量级是 100，房间数是 1，两个方向的梯度差了几十倍。等高线被拉成一根很细很长的椭圆，梯度方向几乎垂直于真正的最短路径，于是来回横跳。学习率调大了就飞出去，调小了就在原地磨。

标准化之后，两个特征都是均值 0、标准差 1，等高线接近圆形，一个学习率就能同时喂饱两个方向。

---

## 七、和闭式解对一下

线性回归有解析解，`numpy` 里一行：

```python
A = np.column_stack([Xtr_s, np.ones(len(tr))])
coef, *_ = np.linalg.lstsq(A, ytr, rcond=None)
print("闭式解 w =", np.round(coef[:2], 3), "  b =", round(coef[2], 3))
```

```
闭式解 w = [13.565 47.615]   b = 183.634
```

和梯度下降跑出来的一模一样，小数点后三位都没差。

那为什么还要学梯度下降？因为闭式解要算 $(X^\top X)^{-1}$，这一步的代价是特征数的三次方，特征上万就慢了，还吃内存。梯度下降每轮只碰一次数据，特征再多也能跑。参数上亿的模型，实际用的都是它这一路。

---

## 八、三个容易踩的坑

⚠️ **一、学习率太大，loss 直接炸。** 标准化之后把 $\eta$ 调到 $1.0$ 或 $2.0$，200 轮后 loss 是 `6.06e+24` 和 `6.44e+207`——不是没收敛，是数值溢出了。numpy 会顺手给你一句 `RuntimeWarning: overflow encountered in square`，看到这句就别往下调了，先降学习率。

⚠️ **二、梯度忘了除以 $n$。** 把 `2 / len(ytr)` 删掉，200 轮后 loss 是 `inf`。梯度被放大了 160 倍，相当于把学习率乘了 160。公式里的 $\frac{1}{n}$ 不是装饰。

⚠️ **三、测试集用了自己的均值和标准差。** 这是上一篇讲过的数据泄漏，在这里特别容易犯：`Xte.mean()` 写起来太顺手了。测试集的 `mu` 和 `sd` 必须来自训练集，否则测试成绩会偏乐观。

---

## 九、下一步能往哪走

三个方向，挑一个顺手的：

- **加正则化。** 在 loss 后面加 $\lambda \|w\|^2$，梯度多一项 $2\lambda w$，这就是岭回归（Ridge）。它治的是上一篇说过的过拟合。
- **换成分类。** 把输出过一遍 sigmoid，损失换成交叉熵，代码结构几乎不用改，那就是逻辑回归。
- **换成小批量。** 现在每轮都用全部 160 条算梯度。改成每次抽 32 条，就是 mini-batch，深度学习里的 `batch_size` 干的就是这件事。

---

## 结语

这一篇真正要紧的只有两行：算一次梯度，更新一次参数。剩下的全是工程细节：量纲、学习率、除以几、用谁的均值。

把这些细节踩过一遍，再回去看 `model.fit(X, y)`，它就不是黑箱了。

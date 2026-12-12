# -*- coding: utf-8 -*-
"""在已修订的三篇里追加内容。原则：只新增，原有的行只做一处编号顺延（5.4→5.5）。"""
import io, os

BASE = r'D:\11my_webiside\myBlog\source\_posts'

INTRO_13 = """### 1.3 人工智能、机器学习、深度学习是什么关系

这三个词经常被混着用，其实是套娃：

**人工智能（AI）** 最大，凡是让机器表现得“聪明”的做法都算。
**机器学习（ML）** 是其中的一部分，特点是能力来自数据，而不是人把规则一条条写进去。
**深度学习（DL）** 又是机器学习的一部分，用的是多层神经网络。

所以深度学习确实是 AI 的子集。日常聊天里怎么用都行，写文档时最好分清楚。

"""

INTRO_KNN = """### 5.4 K 近邻（KNN）：不训练，直接找邻居

KNN 没有训练过程。它把训练数据原样存起来，来了一个新样本，就计算它离谁最近，取最近的 K 个邻居投票（做分类）或者取平均（做回归）。

好处是简单、好解释；代价是每次预测都要跟训练数据算一遍距离，数据一大就慢。另外它对量纲很敏感——面积这种大数字会盖过房间数，所以用 KNN 之前必须缩放。下一篇的代码里用的就是它。

"""

HIS_1989 = """* **1989年：** Yann LeCun 把卷积神经网络用在手写数字识别上（LeNet），这是 CNN 最早的实用形态之一。当时它常被用来读邮政编码和支票上的数字，但受算力限制，网络只能做得很浅。
"""

HIS_GPT3 = """* **2020年 GPT-3：** 参数量做到 1750 亿。更关键的是它让“给几个例子就能做新任务”（few-shot）这条路被广泛接受，从此“预训练 + 提示词”成了主流，不必为每个任务重新训练一遍。
"""

HIS_LESSON4 = """4. **工程细节常被忽略：** 反向传播 1986 年就有了，可它真正好用要等到 2012 年。很多“太超前”的想法，缺的只是算力和数据。
"""

DATA_25 = """### 2.5 特征不是越多越好

把能想到的特征全塞进去，通常不会更好。维度一高，样本在空间里变得稀疏，“离得近”这件事本身就不太有意义了（叫维度灾难）；噪声特征还会让模型学到假规律。

几种常见的筛法：

- **方差过滤**：一列几乎不变的特征，基本没有信息量。
- **相关系数**：和标签几乎不相关的特征，先怀疑它。
- **树模型的 `feature_importances_`**：训练完看谁贡献大，再决定留不留。

"""

DATA_54 = """### 5.4 ROC 与 AUC

前面几个指标都要先定一个阈值。想连阈值一起看，就画 ROC 曲线：横轴是假阳性率（FP / 全部负例），纵轴是真阳性率（TP / 全部正例），从 (0, 0) 一路扫到 (1, 1)。

曲线越往左上角鼓，说明同样的误报代价下能抓到更多正例。曲线下的面积就是 AUC，0.5 等于瞎猜，1.0 是完美。AUC 不用定阈值，也不像准确率那样容易被类别比例带偏，所以类别不平衡时它更靠谱。

"""


def after(name, anchor, block, expect=1):
    p = os.path.join(BASE, name)
    s = io.open(p, encoding='utf-8').read()
    c = s.count(anchor)
    assert c == expect, 'ANCHOR %s x%d: %s' % (name, c, anchor[:40])
    s = s.replace(anchor, anchor + block)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('  + %s  <- %s' % (name, anchor.strip()[:24]))


def swap(name, old, new):
    p = os.path.join(BASE, name)
    s = io.open(p, encoding='utf-8').read()
    assert s.count(old) == 1, 'SWAP %s: %s' % (name, old[:30])
    io.open(p, 'w', encoding='utf-8').write(s.replace(old, new))
    print('  ~ %s  %s -> %s' % (name, old.strip()[:20], new.strip()[:20]))


print('intro')
after('machine-learning-intro-revised.md',
      '3. **算法优化：** 神经网络架构（比如 Transformer）一直在改。\n\n', INTRO_13)
after('machine-learning-intro-revised.md',
      '### 5.3 决策树与随机森林 (Decision Trees & Random Forest)', '')  # 存在性自检
swap('machine-learning-intro-revised.md',
     '### 5.4 神经网络与深度学习 (Neural Networks)',
     '### 5.5 神经网络与深度学习 (Neural Networks)')
p = os.path.join(BASE, 'machine-learning-intro-revised.md')
s = io.open(p, encoding='utf-8').read()
mark = '### 5.5 神经网络与深度学习 (Neural Networks)'
assert s.count(mark) == 1
s = s.replace(mark, INTRO_KNN + mark)
io.open(p, 'w', encoding='utf-8').write(s)
print('  + KNN inserted before 5.5')

print('history')
after('machine-learning-history-revised.md',
      '多层神经网络怎么训练，这个问题算是有了办法。\n', HIS_1989)
after('machine-learning-history-revised.md',
      '后来的大语言模型（LLM）大多建在它上面。\n', HIS_GPT3)
after('machine-learning-history-revised.md',
      '不要轻易否定任何一个技术方向。\n', HIS_LESSON4)

print('data')
after('machine-learning-data-and-features-revised.md',
      '它不会自己想到"身高和体重应该结合起来看"，这一步得人来设计。\n\n', DATA_25)
after('machine-learning-data-and-features-revised.md',
      '- **两者都重要** → 看 F1。\n\n', DATA_54)
print('done')

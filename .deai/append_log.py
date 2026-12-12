# -*- coding: utf-8 -*-
import io
p = r'D:\11my_webiside\myBlog\.deai\revision-log-ml.md'
add = u'''

---

# 补记（第二轮）：内容加料 + 新文章

## 一、三篇的加料（只增不删，front-matter 的 date 一律未动）

| 篇目 | 位置 | 加了什么 |
|:--|:--|:--|
| intro | 一、新增 `### 1.3 人工智能、机器学习、深度学习是什么关系` | AI ⊃ ML ⊃ DL 的包含关系，各举一个例子；说明三者不是并列的三种技术 |
| intro | 五、新增 `### 5.4 K 近邻（KNN）：不训练，直接找邻居` | KNN 没有训练过程、把训练集当模型存着、K 的选择；原 5.4 顺延为 5.5 |
| history | 三、新增 1989 年条目 | LeCun 用 CNN 识别手写数字（LeNet） |
| history | 五、新增 2020 年 GPT-3 条目 | 1750 亿参数、few-shot |
| history | 六、总结新增第 4 条 | 工程细节常被忽略 |
| data | 二、新增 `### 2.5 特征不是越多越好` | 维度灾难、方差过滤 / 相关系数 / feature_importances_ |
| data | 五、新增 `### 5.4 ROC 与 AUC` | 与阈值无关、0.5 等于瞎猜、类别不平衡时比准确率靠谱 |

加料脚本 `.deai/expand_ml.py`；校验脚本 `.deai/verify_additive.py` 确认「只有新增 + 一处小节编号顺延」，代码块与公式块逐字未动。

日期核对（脚本 `.deai/promote_revised.py` 打印）：

| 篇目 | front-matter date |
|:--|:--|
| machine-learning-intro | 2026-04-19 12:54:39（未变） |
| machine-learning-history | 2026-04-19 22:54:39（未变） |
| machine-learning-data-and-features | 2026-05-03 20:30:00（未变） |

## 二、新文章

`source/_posts/machine-learning-linear-regression.md`，《手写线性回归：梯度下降到底在干什么》，date `2026-12-13 00:20:00`（按你的要求发今天），tags AI / 科技 / 机器学习，categories 技术笔记，mathjax: true。

正文里每一个数字都是真跑出来的，不是估的。数据集是脚本自己造的（`rng.default_rng(42)`，n=200，8:2 划分），所以「真实系数」已知，可以直接对账：

| 项目 | 实际输出 |
|:--|:--|
| 训练 / 测试 | 160 / 40 |
| 训练集 mu / sd | [89.647 3.05] / [17.437 1.54] |
| 梯度下降 w / b | [13.565 47.615] / 183.634 |
| loss（第 0/1/5/20/100/199 轮） | 36322.55 → 23239.31 → 3935.13 → 69.26 → 64.51 → 64.51 |
| 测试集 R² | 0.9732 |
| 换算回原始量纲 w | [0.778 30.913]（造数据用的是 0.8 和 30） |
| 闭式解 lstsq | w [13.565 47.615]、b 183.634（与梯度下降三位小数一致） |
| 反例：原始特征 η=1e-4 / 1e-3 / 0.1 | 2176.5 / inf / inf |
| 反例：标准化后 η=1.0 / 2.0 | 6.06e+24 / 6.44e+207 |
| 反例：梯度忘除 n | inf |

校验脚本 `.deai/verify_post.py`：把博文里贴出的两个 python 代码块原样抽出来拼接执行，输出与正文逐字一致；另外单独验证了正文那句「用原始特征、同样的学习率 0.1 也会把 loss 送进 inf」，确实成立。

## 三、发布

`hexo generate` 34 个文件全绿，9 篇文章（原 8 篇 + 新 1 篇），`public/` 里没有任何 `-revised` 残留；`hexo deploy` 已推送到 `github.com:1TRhez/1TRhez.github.io.git` 的 `main`（a341de5..20c020a）。三份 `-revised.md` 已归档到 `.deai/revised-archive/`，不再放在 `source/_posts`（否则 Hexo 会把它们当成三篇重复文章一起发出去）。

## 四、Needs Verification（本轮新增）

| 条目 | 位置 | 需要你确认什么 |
|:--|:--|:--|
| 1989 年 LeCun 的 LeNet「常被用来读邮政编码和支票上的数字」 | history 三 | 这句话是我按公开资料补的（美国 90 年代确实有大量银行/邮政 OCR 应用），但没有具体出处。要么你接受这个表述，要么我删掉后半句 |
| 2020 年 GPT-3「1750 亿参数」 | history 五 | 数字是公开的，无需查证；但「few-shot」的说法如果你想更保守可以改成「少量示例即可完成新任务」 |
| 房价例子（面积/房间数/价格） | 新文章 四 | 数据是脚本合成的，不是真实房价。正文已写明「先自己造一份」，但如果读者可能误读，可以在开头加一句「以下数据全部为模拟」 |
| 新文章里 KNN、ROC/AUC、维度灾难 | intro 1.3 / data 5.4 / data 2.5 | 都是教科书级常识，未逐条附引用；若你要给竞赛老师看，建议我补两三个可查的出处 |
'''
with io.open(p, 'a', encoding='utf-8', newline='\n') as f:
    f.write(add)
print('已追加，当前行数:', io.open(p, encoding='utf-8').read().count('\n'))

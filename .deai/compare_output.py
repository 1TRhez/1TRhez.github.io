# -*- coding: utf-8 -*-
"""机械比对：把文中的 python 代码块原样跑一遍，逐行检查它打印的每一行是否原样出现在正文里。
不是靠眼睛比，是靠字符串包含。缺一行就报缺。"""
import io, re, sys
import numpy as np

MD = r'D:\11my_webiside\myBlog\source\_posts\machine-learning-linear-regression.md'
md = io.open(MD, encoding='utf-8').read()
blocks = re.findall(r'```python\n(.*?)```', md, re.S)
code = blocks[0] + '\n' + blocks[1]

buf = io.StringIO()
old = sys.stdout
sys.stdout = buf
g = {}
try:
    exec(compile(code, 'post_block', 'exec'), g)
    exec(compile(blocks[2], 'post_block3', 'exec'), g)
finally:
    sys.stdout = old

lines = [l.strip() for l in buf.getvalue().split('\n') if l.strip()]
print('代码块打印了 %d 行，逐行核对是否原样出现在正文：' % len(lines))
missing = []
for l in lines:
    ok = l in md
    if not ok:
        missing.append(l)
    print(('  在  ' if ok else '  缺  ') + l)

print()
print('结果：%d/%d 行在正文中出现，缺失 %d 行' % (len(lines) - len(missing), len(lines), len(missing)))
sys.exit(1 if missing else 0)

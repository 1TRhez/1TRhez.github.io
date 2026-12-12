# -*- coding: utf-8 -*-
"""第三轮：一致性收尾 + 交付前校验。"""
import io, os, re

BASE = r'D:\11my_webiside\myBlog\source\_posts'
NAMES = ['machine-learning-intro', 'machine-learning-history',
         'machine-learning-data-and-features']

# 1) 回退 intro 正文 H1，保持与 front-matter title 一致
p = os.path.join(BASE, 'machine-learning-intro-revised.md')
s = io.open(p, encoding='utf-8').read()
old = '# 机器学习深度入门\n'
new = '# 机器学习深度入门：从零到一的进化之路\n'
assert s.count(old) == 1
io.open(p, 'w', encoding='utf-8').write(s.replace(old, new))

# 2) 软化一处绝对化表述
p = os.path.join(BASE, 'machine-learning-data-and-features-revised.md')
s = io.open(p, encoding='utf-8').read()
old = '缺失值、异常值、重复行，任何一样不处理都会出事。'
new = '缺失值、异常值、重复行，漏掉哪一样都容易出问题。'
assert s.count(old) == 1
io.open(p, 'w', encoding='utf-8').write(s.replace(old, new))


def load(n, suffix=''):
    return io.open(os.path.join(BASE, n + suffix + '.md'), encoding='utf-8').read()


def code_blocks(t):
    return re.findall(r'```.*?```', t, re.S)


def dollars(t):
    return re.findall(r'\$\$.*?\$\$', t, re.S)


def digits(t):
    return re.findall(r'\d+', t)


def seps(t):
    return [l for l in t.splitlines() if re.match(r'^\|[\s:\-|]+\|$', l)]


def heads(t):
    return [l for l in t.splitlines() if l.startswith('#')]


def fm(t):
    return t.split('---')[1]


ok = True
for n in NAMES:
    a, b = load(n), load(n, '-revised')
    checks = [
        ('代码块', code_blocks(a) == code_blocks(b)),
        ('公式块', dollars(a) == dollars(b)),
        ('数字序列', digits(a) == digits(b)),
        ('表格分隔行', seps(a) == seps(b)),
        ('图片', a.count('<img') == b.count('<img')),
        ('标题数量', len(heads(a)) == len(heads(b))),
        ('front-matter 除 title 外一致',
         [l for l in fm(a).splitlines() if not l.startswith('title:')] ==
         [l for l in fm(b).splitlines() if not l.startswith('title:')]),
        ('行数', len(a.splitlines()) == len(b.splitlines())),
    ]
    print('==', n)
    for label, good in checks:
        print('   %-28s %s' % (label, 'PASS' if good else 'FAIL'))
        ok = ok and good

print('\nALL PASS' if ok else '\nHAS FAIL')

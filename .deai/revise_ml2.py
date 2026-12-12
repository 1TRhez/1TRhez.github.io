# -*- coding: utf-8 -*-
"""第二轮：对 -revised.md 再做定点措辞替换。"""
import io, os, re

BASE = r'D:\11my_webiside\myBlog\source\_posts'

EDITS = {
    'machine-learning-intro-revised.md': [
        ('工业级大模型开发利器。', '工业级开发里的常见选择。'),
    ],
    'machine-learning-history-revised.md': [
        ('他本人也最早用上了“Machine Learning”这个说法。',
         '他也是最早用“Machine Learning”这个说法的人。'),
    ],
    'machine-learning-data-and-features-revised.md': [
        ('这话可以写成便签贴在屏幕上。', '这话不算夸张。'),
        ('到这里，你已经走完了一个完整项目的闭环：',
         '到这里，你已经把一个项目从头到尾走了一遍：'),
        ('看会了和写出来，中间隔着一条河。', '看会了和写出来是两回事。'),
    ],
}


def numbers(text):
    return re.findall(r'\d+', text)


for name, pairs in EDITS.items():
    p = os.path.join(BASE, name)
    s = io.open(p, encoding='utf-8').read()
    before = numbers(s)
    for old, new in pairs:
        if old not in s:
            raise SystemExit('MISS %s: %s' % (name, old))
        s = s.replace(old, new)
    if numbers(s) != before:
        raise SystemExit('NUM DIFF %s' % name)
    io.open(p, 'w', encoding='utf-8').write(s)
    print('OK %s chars %d -> %d' % (name, len(io.open(p, encoding='utf-8').read()), len(s)))

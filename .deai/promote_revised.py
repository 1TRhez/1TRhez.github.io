# -*- coding: utf-8 -*-
"""把 -revised.md 的内容落到原标题文件，日期保持不变；再把 -revised.md 移出 _posts 留档。"""
import io, os, re, shutil

PUB = r'D:\11my_webiside\myBlog\source\_posts'
ARC = r'D:\11my_webiside\myBlog\.deai\revised-archive'
os.makedirs(ARC, exist_ok=True)

names = ['machine-learning-intro', 'machine-learning-history', 'machine-learning-data-and-features']

def rd(p):
    return io.open(p, encoding='utf-8').read()

ok = True
for nm in names:
    old_p = os.path.join(PUB, nm + '.md')
    new_p = os.path.join(PUB, nm + '-revised.md')
    old, new = rd(old_p), rd(new_p)
    do = re.search(r'^date: .*$', old, re.M)
    dn = re.search(r'^date: .*$', new, re.M)
    to = re.search(r'^title: .*$', old, re.M)
    tn = re.search(r'^title: .*$', new, re.M)
    same_date = (do.group(0) == dn.group(0))
    print(nm)
    print('  原 date:', do.group(0), '| revised date:', dn.group(0), '| 一致:', same_date)
    print('  原 title:', to.group(0))
    print('  new title:', tn.group(0))
    print('  行数 原/新:', old.count('\n'), '/', new.count('\n'))
    if not same_date:
        ok = False
        print('  !! 日期不一致，跳过')
        continue
    io.open(old_p, 'w', encoding='utf-8', newline='\n').write(new)
    shutil.move(new_p, os.path.join(ARC, nm + '-revised.md'))
    print('  -> 已写回原名，-revised 归档到 .deai/revised-archive/')

print('\n_posts 里还剩的 -revised:', [f for f in os.listdir(PUB) if 'revised' in f])
print('全部日期一致:', ok)

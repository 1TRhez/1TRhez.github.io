# -*- coding: utf-8 -*-
import io, re
p = r'D:\11my_webiside\myBlog\public\2026\12\13\machine-learning-linear-regression\index.html'
t = io.open(p, encoding='utf-8').read()
for key in ['inlineMath', 'displayMath', 'tex:', 'tags:']:
    print('==', key, '出现', t.count(key), '次')
m = re.search(r'tex:\s*\{.{0,600}', t, re.S)
if m:
    print('--- tex 配置 ---')
    print(m.group(0)[:600])
else:
    print('--- 未找到 tex 配置，说明用的是 MathJax 默认（inline 只认 \\( \\)）---')
# 正文里行内公式是否为 \( ... \)（pandoc 转换）还是保留 $
print('行内 \\( 出现:', t.count('\\('), '  行内 $ 单美元出现:', len(re.findall(r'(?<!\$)\$(?!\$)', t)))
i = t.find('条样本')
print('样本句片段:', t[i-30:i+120])

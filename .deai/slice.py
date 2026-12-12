# -*- coding: utf-8 -*-
"""把超长整页截图切成可看的段落：slice.py in.png out_prefix [seg_h]"""
import sys, os
from PIL import Image

src = sys.argv[1]
prefix = sys.argv[2]
seg = int(sys.argv[3]) if len(sys.argv) > 3 else 2200

im = Image.open(src)
w, h = im.size
n = 0
y = 0
while y < h:
    box = (0, y, w, min(y + seg, h))
    part = im.crop(box)
    # 太高的窄图会限制阅读，统一缩到宽 1100（小于就不放大）
    if part.width > 1100:
        part = part.resize((1100, int(part.height * 1100 / part.width)), Image.LANCZOS)
    fp = f'{prefix}-{n:02d}.png'
    part.save(fp, optimize=True)
    print(fp, part.size)
    n += 1
    y += seg

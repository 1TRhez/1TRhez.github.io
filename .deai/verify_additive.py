# -*- coding: utf-8 -*-
"""增量校验：与原稿相比，除了标题编号顺延一处，其余只允许新增行。"""
import io, os, difflib

B = r"D:\11my_webiside\myBlog\source\_posts"
NAMES = ["machine-learning-intro", "machine-learning-history",
         "machine-learning-data-and-features"]

for n in NAMES:
    a = io.open(os.path.join(B, n + ".md"), encoding="utf-8").read().splitlines()
    b = io.open(os.path.join(B, n + "-revised.md"), encoding="utf-8").read().splitlines()
    removed = [l for l in difflib.unified_diff(a, b, n=0)
               if l.startswith("-") and not l.startswith("---")]
    added = [l for l in difflib.unified_diff(a, b, n=0)
             if l.startswith("+") and not l.startswith("+++")]
    print("==", n, "原 %d 行 -> 现 %d 行｜新增 %d 行｜删除/改动 %d 行"
          % (len(a), len(b), len(added), len(removed)))
    for l in removed:
        print("   -", l[:90])
    # 代码块与公式必须逐字未动
    import re
    ca = re.findall(r"```.*?```", "\n".join(a), re.S)
    cb = re.findall(r"```.*?```", "\n".join(b), re.S)
    da = re.findall(r"\$\$.*?\$\$", "\n".join(a), re.S)
    db = re.findall(r"\$\$.*?\$\$", "\n".join(b), re.S)
    print("   代码块一致:", ca == cb, "｜公式块一致:", da == db)

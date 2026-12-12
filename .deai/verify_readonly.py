# -*- coding: utf-8 -*-
import io, os, re

B = r"D:\11my_webiside\myBlog\source\_posts"
NAMES = ["machine-learning-intro", "machine-learning-history",
         "machine-learning-data-and-features"]


def L(n, s=""):
    return io.open(os.path.join(B, n + s + ".md"), encoding="utf-8").read()


ok = True
for n in NAMES:
    a, b = L(n), L(n, "-revised")
    code = lambda t: re.findall(r"```.*?```", t, re.S)
    math = lambda t: re.findall(r"\$\$.*?\$\$", t, re.S)
    num = lambda t: re.findall(r"\d+", t)
    sep = lambda t: [l for l in t.splitlines() if re.match(r"^\|[\s:\-|]+\|$", l)]
    head = lambda t: [l for l in t.splitlines() if l.startswith("#")]
    rows = [("code", code(a) == code(b)), ("math", math(a) == math(b)),
            ("digits", num(a) == num(b)), ("tblsep", sep(a) == sep(b)),
            ("heads", len(head(a)) == len(head(b))),
            ("lines", len(a.splitlines()) == len(b.splitlines()))]
    print(n, " ".join("%s:%s" % (k, "OK" if v else "FAIL") for k, v in rows))
    ok = ok and all(v for _, v in rows)

print("ALL PASS" if ok else "HAS FAIL")
print("intro L12 :", L("machine-learning-intro", "-revised").splitlines()[11])
print("intro fm  :", L("machine-learning-intro", "-revised").splitlines()[1])
print("data  L33 :", L("machine-learning-data-and-features", "-revised").splitlines()[32])
print("hist  fm  :", L("machine-learning-history", "-revised").splitlines()[1])
print("hist  H1  :", L("machine-learning-history", "-revised").splitlines()[11])

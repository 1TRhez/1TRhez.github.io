# -*- coding: utf-8 -*-
"""Spark 官网 UI 打磨：对比度、点击热区、移动端对比表、标题层级。"""
import io, sys

CSS = r"site/css/style.css"
HTML = r"site/index.html"

css = io.open(CSS, encoding="utf-8").read()
html = io.open(HTML, encoding="utf-8").read()

pairs = []

# 1) 次级文本对比度：暗色 3.09:1 → 4.67:1；浅色 2.10:1 → 4.68:1
pairs.append((css, "--text-3: #625e5d;", "--text-3: #7f7a79;", "css"))
pairs.append((css, "--text-3: #a39a99;", "--text-3: #6f6868;", "css"))

# 2) 页脚链接点击高度 18px → 24px（WCAG 2.5.8 最小值）
pairs.append((css,
 """.footer li { font-size: 13.5px; color: var(--text-2); }""",
 """.footer li { font-size: 13.5px; color: var(--text-2); }
.footer li a { display: inline-block; padding: 3px 0; }""", "css"))

# 3) 验收模型 h4 → h3：同步选择器，视觉不变
pairs.append((css,
 """.council__verifier h4 { font-size: 17px;""",
 """.council__verifier h3 { font-size: 17px;""", "css"))
pairs.append((html,
 """<h4>验收模型</h4>""",
 """<h3>验收模型</h3>""", "html"))

log = []
for _s, old, new, kind in pairs:
    if kind == "css":
        n = css.count(old)
        if n != 1:
            print("MISS css(%d): %s" % (n, old[:50])); sys.exit(1)
        css = css.replace(old, new)
    else:
        n = html.count(old)
        if n != 1:
            print("MISS html(%d): %s" % (n, old[:50])); sys.exit(1)
        html = html.replace(old, new)
    log.append((old, new))

# 4) 移动端对比表：首列吸附，滚动时维度名不丢
block = """
/* 窄屏对比表：首列吸附，横向滚动时维度名始终可见 */
@media (max-width: 820px) {
  table.compare th:first-child,
  table.compare td:first-child {
    position: sticky;
    left: 0;
    z-index: 2;
    background: var(--bg-1);
    box-shadow: 1px 0 0 var(--border);
  }
  table.compare thead th:first-child { background: var(--bg-2); z-index: 3; }
}
"""
anchor = "@media (max-width: 820px) {"
idx = css.find(anchor)
if idx < 0:
    print("MISS: 找不到 820px 断点"); sys.exit(1)
css = css[:idx] + block.lstrip("\n") + "\n" + css[idx:]

io.open(CSS, "w", encoding="utf-8", newline="").write(css)
io.open(HTML, "w", encoding="utf-8", newline="").write(html)

with io.open(".deai/rewrite-spark.log", "a", encoding="utf-8") as f:
    for old, new in log:
        f.write("### 原文\n%s\n### 改后\n%s\n\n" % (old.strip(), new.strip()))
    f.write("### 新增样式\n`--text-3` 暗色 #625e5d→#7f7a79（3.09:1→4.67:1）、浅色 #a39a99→#6f6868（2.10:1→4.68:1）；"
            "`.footer li a` 加 3px 纵向内边距（18px→24px）；"
            "820px 以下 `table.compare` 首列 sticky；`.council__verifier h4`→`h3`。\n\n")
print("OK  %d 处 + 1 段新样式" % len(log))

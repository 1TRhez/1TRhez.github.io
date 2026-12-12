# -*- coding: utf-8 -*-
"""把三份宣传页的文案按「可读文本」导出，便于审稿。
输出：.deai/audit/{spark,focusbuzz,lumistdo}.txt（保留层级缩进，去掉 style/script）"""
import io, os, re

ROOT = r'D:\11my_webiside\myBlog'
OUT = os.path.join(ROOT, '.deai', 'audit')
os.makedirs(OUT, exist_ok=True)

from html.parser import HTMLParser

SKIP = {'script', 'style', 'svg', 'noscript'}
BLOCK = {'p', 'div', 'section', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
         'header', 'footer', 'nav', 'br', 'tr', 'td', 'th', 'blockquote', 'figcaption'}


class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.skip = 0
        self.out = []
        self.tagstack = []

    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag in BLOCK:
            self.out.append(('\n', self.depth))
            self.depth = 0
        if tag == 'li':
            self.out.append(('  • ', 0))

    def handle_endtag(self, tag):
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in BLOCK:
            self.out.append(('\n', 0))

    def handle_data(self, data):
        if self.skip:
            return
        t = re.sub(r'\s+', ' ', data)
        if t.strip():
            self.out.append((t, 0))

    def text(self):
        buf = ''.join(s for s, _ in self.out)
        buf = re.sub(r'\n\s*\n+', '\n\n', buf)
        return buf.strip()


FILES = [
    ('spark', r'site\index.html'),
    ('focusbuzz', r'layout\project-focusbuzz.pug'),
    ('lumistdo', r'layout\project-lumistdo.pug'),
]

for name, rel in FILES:
    src = io.open(os.path.join(ROOT, rel), encoding='utf-8').read()
    if name == 'spark':
        p = Text()
        p.feed(src)
        txt = p.text()
        lines = txt.split('\n')
    else:
        # pug：把标签行抽成文本，保留结构
        lines = []
        for ln in src.split('\n'):
            m = re.match(r'^(\s*)(\|\s*)?(.+)$', ln)
            if not m:
                continue
            raw = m.group(3)
            # 去掉标签名与属性，只留文本节点
            raw = re.sub(r'^\s*(?:doctype|extends|block|include|mixin|script|style)?[^\n]*', '', raw) if False else raw
            txt = re.sub(r'^\s*[a-zA-Z0-9_.\-]+(?:\([^)]*\))?\s*', '', raw)
            txt = re.sub(r'^[:|]\s*', '', txt)
            txt = re.sub(r'<[^>]+>', '', txt)
            if txt.strip():
                lines.append(m.group(1) + txt.strip())
    body = '\n'.join(lines)
    fp = os.path.join(OUT, name + '.txt')
    io.open(fp, 'w', encoding='utf-8', newline='\n').write(body)
    print(name, len(body), 'chars ->', fp)

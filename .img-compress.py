# -*- coding: utf-8 -*-
"""一次性脚本：无损路径地压缩博客图片（只替换文件内容，不改文件名/目录结构）。"""
from PIL import Image
import io
import os
import shutil

BACKUP = os.path.join('..', '_img-backup-原始图片')
DIRS = ['source/Blogimg', 'source/_posts/Blogimg']

# 目标：JPEG 用 quality=86 + optimize + progressive，长边限制到 1200px
JPEG_QUALITY = 86
MAX_EDGE = 1200
MAX_BYTES = 450 * 1024


def encode_jpeg(im, quality):
    buf = io.BytesIO()
    im.save(buf, format='JPEG', quality=quality, optimize=True, progressive=True)
    return buf.getvalue()


def shrink_to_target(im):
    """先按长边限制缩放，再按需降质量，保证不超过 MAX_BYTES。"""
    w, h = im.size
    long_edge = max(w, h)
    if long_edge > MAX_EDGE:
        scale = MAX_EDGE / long_edge
        im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    for q in (JPEG_QUALITY, 84, 82, 80, 78):
        data = encode_jpeg(im, q)
        if len(data) <= MAX_BYTES or q == 78:
            return im, data, q
    return im, data, 78


# 只有原始尺寸超过这个值才考虑缩放：照片显示宽度仅 400~500 CSS px，
# 1200px 已经足够清晰，再大只是浪费流量。
RESIZE_ABOVE = 1400
# 压缩后必须至少小这么多才算值得（否则保持原文件，避免无意义的重编码损失）
MIN_GAIN = 0.20


def restore(bak, path):
    """把备份的原图放回去。"""
    if os.path.exists(bak):
        shutil.copy2(bak, path)
        return True
    return False


def settle(path, bak, before):
    """比较原图与压缩结果；不划算就回退，返回 (最终字节数, 说明)。"""
    im = Image.open(bak)
    im.load()
    fmt = im.format
    long_edge = max(im.size)

    if im.mode in ('RGBA', 'LA', 'P'):
        rgba = im.convert('RGBA')
        alpha_used = rgba.getchannel('A').getextrema()[0] < 255
        rgb = rgba.convert('RGB')
    else:
        alpha_used = False
        rgb = im.convert('RGB')

    # 条件：尺寸偏大，或者是不透明的大 PNG（照片用 PNG 存是纯浪费）
    if long_edge > RESIZE_ABOVE or (fmt == 'PNG' and not alpha_used):
        im2, data, q = shrink_to_target(rgb)
        gain = 1 - len(data) / before
        if gain >= MIN_GAIN:
            with open(path, 'wb') as f:
                f.write(data)
            return len(data), (f'{fmt} {im.size[0]}x{im.size[1]} -> JPEG q{q} '
                               f'{im2.size[0]}x{im2.size[1]}  (-{gain*100:.0f}%)')
        restore(bak, path)
        return before, f'只省 {gain*100:.0f}%，不划算，已回退为原图'

    restore(bak, path)
    return before, f'{fmt} {long_edge}px 本就够小，保持原图不动'


def main():
    os.makedirs(BACKUP, exist_ok=True)
    total_before = total_after = 0

    for d in DIRS:
        for name in sorted(os.listdir(d)):
            path = os.path.join(d, name)
            if not os.path.isfile(path):
                continue

            bak_dir = os.path.join(BACKUP, d.replace('/', '__'))
            os.makedirs(bak_dir, exist_ok=True)
            bak = os.path.join(bak_dir, name)
            if not os.path.exists(bak):
                shutil.copy2(path, bak)

            before = os.path.getsize(bak)
            after, note = settle(path, bak, before)
            total_before += before
            total_after += after
            print(f'{"OK  " if after < before else "KEEP"} {path}')
            print(f'     {note}')
            print(f'     {before/1024:8.1f} KB -> {after/1024:8.1f} KB')

    print()
    print(f'合计: {total_before/1024/1024:.2f} MB -> {total_after/1024/1024:.2f} MB '
          f'(省 {(total_before-total_after)/1024/1024:.2f} MB)')
    print(f'原图备份在: {os.path.abspath(BACKUP)}')


if __name__ == '__main__':
    main()

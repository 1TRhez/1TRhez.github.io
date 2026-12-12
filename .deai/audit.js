/**
 * audit.js — 不用眼睛也能查的 UI 体检：对比度、点击尺寸、溢出、裁切、图片尺寸、标题层级。
 *   node .deai/audit.js <url> [width] [height]
 * 输出 JSON 到 stdout（.deai/shots/*.audit.json 由调用方重定向）。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [url, w = '1440', h = '900', outFile = ''] = process.argv.slice(2);
const PORT = 9800 + Math.floor(Math.random() * 150);
const profile = path.join(process.env.TEMP || '.', 'edge-audit-' + PORT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const AUDIT = `(() => {
  const parse = (c) => {
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const p = m[1].split(',').map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const blend = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
  };
  const effBg = (el) => {
    let n = el;
    let bg = { r: 9, g: 10, b: 12, a: 1 };
    const stack = [];
    while (n && n.nodeType === 1) {
      const st = getComputedStyle(n);
      const c = parse(st.backgroundColor);
      if (c && c.a > 0.01) { stack.push(c); }
      n = n.parentElement;
    }
    for (let i = stack.length - 1; i >= 0; i--) bg = blend(stack[i], bg);
    return bg;
  };

  const vw = window.innerWidth;
  const out = { url: location.href, vw, docH: document.documentElement.scrollHeight, lowContrast: [], tapSmall: [], clipped: [], tables: [], imgNoSize: [], headingSkips: [], tiny: [], anchors: [] };

  const textEls = [...document.querySelectorAll('p, li, td, th, span, a, b, strong, em, small, h1, h2, h3, h4, h5, h6, figcaption, label, button, dt, dd, code')];
  const seen = new Set();
  for (const el of textEls) {
    const txt = (el.textContent || '').trim();
    if (!txt || el.closest('svg') || el.offsetParent === null) continue;
    const st = getComputedStyle(el);
    const fs = parseFloat(st.fontSize);
    const fg0 = parse(st.color);
    if (!fg0) continue;
    const bg = effBg(el);
    const fg = blend(fg0, bg);
    const cr = ratio(fg, bg);
    const large = fs >= 24 || (fs >= 18.66 && parseInt(st.fontWeight, 10) >= 700);
    const need = large ? 3 : 4.5;
    if (cr < need) {
      const key = st.color + '|' + Math.round(fs) + '|' + txt.slice(0, 20);
      if (!seen.has(key)) {
        seen.add(key);
        out.lowContrast.push({ cls: (el.className || '').toString().slice(0, 40), fs: Math.round(fs * 10) / 10, cr: Math.round(cr * 100) / 100, need, color: st.color, bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')', text: txt.slice(0, 40) });
      }
    }
    if (fs < 12 && txt.length > 8) {
      out.tiny.push({ cls: (el.className || '').toString().slice(0, 40), fs, text: txt.slice(0, 30) });
    }
  }

  for (const el of document.querySelectorAll('a, button, [role="button"], summary, input[type="checkbox"]')) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0) continue;
    if (r.width < 40 || r.height < 40) {
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30);
      if (label) out.tapSmall.push({ w: Math.round(r.width), h: Math.round(r.height), cls: (el.className || '').toString().slice(0, 40), label });
    }
  }

  for (const el of document.querySelectorAll('p, li, figcaption, .lede, h1, h2, h3, .brand__text, td, th')) {
    if (el.offsetParent === null) continue;
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') {
      out.clipped.push({ cls: (el.className || '').toString().slice(0, 40), cw: el.clientWidth, sw: el.scrollWidth, text: (el.textContent || '').trim().slice(0, 40) });
    }
  }

  for (const t of document.querySelectorAll('table')) {
    const p = t.parentElement;
    out.tables.push({ tableW: Math.round(t.getBoundingClientRect().width), parentW: Math.round(p.getBoundingClientRect().width), scrollW: t.scrollWidth, parentOverflowX: getComputedStyle(p).overflowX, rows: t.rows.length, cols: t.rows[0] ? t.rows[0].cells.length : 0 });
  }

  for (const img of document.querySelectorAll('img')) {
    if (!img.getAttribute('width') || !img.getAttribute('height')) {
      out.imgNoSize.push({ src: (img.getAttribute('src') || '').slice(0, 50), w: img.naturalWidth, h: img.naturalHeight });
    }
  }

  let prev = 0;
  for (const hd of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const lv = Number(hd.tagName[1]);
    if (prev && lv > prev + 1) out.headingSkips.push({ from: prev, to: lv, text: hd.textContent.trim().slice(0, 40) });
    prev = lv;
  }

  // 粘性导航高度 vs 锚点落点
  const nav = document.querySelector('header, .nav, nav');
  const navH = nav ? Math.round(nav.getBoundingClientRect().height) : 0;
  const sec = document.querySelector('section[id], [id="why"], [id="look"]');
  out.stickyNavH = navH;
  if (sec) {
    const cs = getComputedStyle(sec);
    out.anchorScrollMargin = cs.scrollMarginTop;
  }
  out.pageOverflowX = document.documentElement.scrollWidth > vw + 1 ? document.documentElement.scrollWidth : 0;
  out.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return out;
})()`;

async function waitFor(port, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/json/version'); if (r.ok) return await r.json(); } catch (e) {}
    await sleep(250);
  }
  throw new Error('devtools 没起来');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.p = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.p.has(m.id)) {
        const { resolve, reject } = this.p.get(m.id); this.p.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.p.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.p.has(id)) { this.p.delete(id); reject(new Error('timeout ' + method)); } }, 30000);
    });
  }
}

(async () => {
  const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--allow-file-access-from-files', 'about:blank'],
    { detached: true, stdio: 'ignore' });
  try {
    await waitFor(PORT);
    const list = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
    const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile: Number(w) < 600 });
    await cdp.send('Page.navigate', { url });
    await sleep(1500);
    const r = await cdp.send('Runtime.evaluate', { expression: AUDIT, returnByValue: true });
    const json = JSON.stringify(r.result.value, null, 2);
    if (outFile) { fs.writeFileSync(outFile, json, 'utf8'); console.log('written', outFile); }
    else console.log(json);
    ws.close();
  } finally {
    try { process.kill(edge.pid); } catch (e) {}
    await sleep(200);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  }
})();

/**
 * shot.js — 用 Edge(headless) + CDP 截整页图，并顺带量几个布局指标。
 *
 *   node .deai/shot.js <url> <out.png> [width] [height] [--diag]
 *
 * 为什么不用 puppeteer：仓库没装，Node 24 自带 WebSocket，够用。
 * 为什么要自己写：--screenshot 只截视口，这里的页面有八九千像素高。
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const [url, out, w = '1440', h = '900', ...rest] = process.argv.slice(2);
const diag = rest.includes('--diag');
const PORT = 9300 + Math.floor(Math.random() * 400);
const profile = path.join(process.env.TEMP || '.', 'edge-shot-' + PORT);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevtools(port, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return await r.json();
    } catch (e) { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('devtools 没起来');
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('CDP 超时: ' + method));
        }
      }, 45000);
    });
  }
}

(async () => {
  const edge = spawn(EDGE, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--allow-file-access-from-files',
    'about:blank',
  ], { detached: true, stdio: 'ignore' });

  let exitCode = 0;
  try {
    await waitForDevtools(PORT);
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const target = list.find((t) => t.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res);
      ws.addEventListener('error', rej);
    });
    const cdp = new CDP(ws);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: Number(w),
      height: Number(h),
      deviceScaleFactor: 1,
      mobile: Number(w) < 600,
    });
    await cdp.send('Page.navigate', { url });
    await sleep(1400); // 字体与首屏图片
    // 让懒加载图片全部加载：滚到底再回来
    await cdp.send('Runtime.evaluate', {
      expression: `(async () => {
        const H = document.body.scrollHeight;
        for (let y = 0; y < H; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)); }
        window.scrollTo(0, 0);
      })()`,
      awaitPromise: true,
    });
    await sleep(800);

    const metrics = await cdp.send('Page.getLayoutMetrics');
    const cw = Math.ceil(metrics.cssContentSize.width);
    const ch = Math.ceil(metrics.cssContentSize.height);

    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: cw, height: ch, scale: 1 },
    });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log(`已保存 ${out}  ${cw}x${ch}`);

    if (diag) {
      const r = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const vw = window.innerWidth;
          const over = [];
          document.querySelectorAll('body *').forEach((el) => {
            const b = el.getBoundingClientRect();
            if (b.width > 0 && (b.right > vw + 1 || b.left < -1)) {
              over.push({
                tag: el.tagName.toLowerCase(),
                cls: (el.className || '').toString().slice(0, 60),
                left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width),
              });
            }
          });
          const small = [];
          document.querySelectorAll('p, li, td, .lede, .prose p, small, .meta').forEach((el) => {
            const fs = parseFloat(getComputedStyle(el).fontSize);
            if (fs < 13 && el.textContent.trim().length > 20) {
              small.push({ cls: (el.className || '').toString().slice(0, 40), fs, t: el.textContent.trim().slice(0, 30) });
            }
          });
          // 正文行宽（字符）
          const para = document.querySelector('.prose p, section p, .lede');
          let measure = null;
          if (para) {
            const st = getComputedStyle(para);
            const width = para.clientWidth;
            const fs = parseFloat(st.fontSize);
            measure = Math.round(width / fs);
          }
          return {
            vw,
            docH: document.documentElement.scrollHeight,
            overflow: over.slice(0, 25),
            overflowCount: over.length,
            smallText: small.slice(0, 20),
            bodyMeasureChars: measure,
            bodyFont: getComputedStyle(document.body).fontFamily.slice(0, 80),
            h1: document.querySelector('h1') ? getComputedStyle(document.querySelector('h1')).fontSize : null,
          };
        })()`,
        returnByValue: true,
      });
      fs.writeFileSync(out.replace(/\.png$/, '.diag.json'), JSON.stringify(r.result.value, null, 2));
      console.log(JSON.stringify(r.result.value, null, 2).slice(0, 3000));
    }

    ws.close();
  } catch (e) {
    console.error('失败:', e.message);
    exitCode = 1;
  } finally {
    try { process.kill(-edge.pid); } catch (e) { try { edge.kill(); } catch (_) {} }
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
    process.exit(exitCode);
  }
})();

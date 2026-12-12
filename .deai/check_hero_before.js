// 閲?Hero 鏍囬姣忚鐨勫疄闄呰鏁帮細rows 蹇呴』 = 1锛宒ocOverflow 蹇呴』 = 0
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9800 + Math.floor(Math.random() * 150);
const profile = path.join(process.env.TEMP || '.', 'edge-hero-' + PORT);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = 'file:///D:/11my_webiside/myBlog/.deai/tmpbefore/index.html';

(async () => {
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  let ws;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = list.find((x) => x.type === 'page');
      if (p) { ws = p.webSocketDebuggerUrl; break; }
    } catch (e) {}
    await sleep(250);
  }
  if (!ws) { console.log('CDP 娌¤捣鏉?); proc.kill(); process.exit(1); }
  const sock = new WebSocket(ws);
  let id = 0; const pend = new Map();
  sock.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  });
  await new Promise((r) => sock.addEventListener('open', r));
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); sock.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');

  for (const w of [1440, 1180, 960, 820, 640, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
    await send('Page.navigate', { url: URL });
    await sleep(800);
    const r = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const t = document.querySelector('.hero__title');
        const cs = getComputedStyle(t);
        const lh = parseFloat(cs.lineHeight);
        return {
          fs: Math.round(parseFloat(cs.fontSize)),
          lines: [...t.querySelectorAll('.line')].map(el => ({
            t: el.textContent.trim(),
            rows: Math.round(el.getBoundingClientRect().height / lh),
            cw: Math.round(el.clientWidth), sw: Math.round(el.scrollWidth)
          })),
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      })()`
    });
    const v = r.result.value;
    console.log(w, 'fs=' + v.fs, 'overflow=' + v.docOverflow,
      v.lines.map((l) => `${l.t}鈫?{l.rows}琛?sw=${l.sw}/${l.cw}`).join(' | '));
  }
  sock.close(); proc.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  process.exit(0);
})();


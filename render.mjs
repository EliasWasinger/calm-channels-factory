// Usage: node render.mjs stills|video|encode|thumb|balance <episode> [16x9|9x16] [en|es] [t1,t2,...]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright';
const root = path.dirname(fileURLToPath(import.meta.url)), [mode = 'stills', ep, format = '16x9', lang = 'en', times] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.wav': 'audio/wav' };
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (q.method === 'POST') return q.pipe(fs.createWriteStream(path.join(root, 'out', path.basename(f)))).on('finish', () => r.end('ok'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); let bad = false;
p.on('console', m => { if (/error|warn/.test(m.type()) && !/favicon|404/.test(m.text())) console.log('[page]', m.text().slice(0, 800)); }); p.on('pageerror', e => { bad = true; console.log('[error]', e.message); });
try {
  await p.goto(`http://127.0.0.1:${srv.address().port}/page.html?ep=${ep}&format=${format}&lang=${lang}`); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const save = (n, d) => { const o = path.join(root, 'out', n); fs.writeFileSync(o, Buffer.from(d, 'base64')); console.log(o); };
  if (mode === 'encode') { await p.addScriptTag({ url: '/lib/encode.js', type: 'module' }); await p.waitForFunction(() => window.encode); console.log(JSON.stringify(await p.evaluate(() => encode()))); }
  else if (mode === 'video') console.log(JSON.stringify(await p.evaluate(() => record())));
  else if (mode === 'balance') console.log(ep, lang, JSON.stringify(await p.evaluate(() => balance())));
  else if (mode === 'thumb') save(`${ep}-${lang}-thumb.jpg`, await p.evaluate(() => thumb()));
  else for (const t of times ? times.split(',').map(Number) : await p.evaluate(() => beats)) save(`${ep}-${lang}-${format}-${t.toFixed(1)}.jpg`, await p.evaluate(t => frame(t), t));
} finally { await b.close(); srv.close(); } if (bad) process.exit(1);

// Channel art: node brand/render.mjs -> out/brand/banner.jpg (2560x1440, text in the 1546x423 safe area), avatar.png (800x800)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright';
const root = process.cwd(), srv = http.createServer((q, r) => { const f = path.join(root, new URL(q.url, 'http://x').pathname); if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } if (f.endsWith('.html')) r.setHeader('content-type', 'text/html'); fs.createReadStream(f).pipe(r); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
fs.mkdirSync('out/brand', { recursive: true }); const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 2560, height: 2300 } });
await p.goto(`http://127.0.0.1:${srv.address().port}/brand/brand.html`, { waitUntil: 'networkidle' });
await p.locator('#banner').screenshot({ path: 'out/brand/banner.jpg', type: 'jpeg', quality: 92 }); await p.locator('#avatar').screenshot({ path: 'out/brand/avatar.png' }); await b.close(); srv.close();

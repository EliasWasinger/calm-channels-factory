// Exports the depth maps of a move: node gpu/depth.mjs march 20 -> gpu/depth-march.json (rest..top, left and right)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright';
const [move = 'march', n = 20] = process.argv.slice(2), root = path.resolve('.');
const srv = http.createServer((q, r) => { const f = path.join(root, new URL(q.url, 'http://x').pathname); if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/json'); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11'] }), p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/figure.html`);
const d = await p.evaluate(async ([move, n]) => { const m = await import('/lib/figure.js'), o = {}; for (const s of ['L', 'R']) o[s] = Array.from({ length: n + 1 }, (_, i) => m.depthMap(move, s, i / n)); return o; }, [move, +n]);
fs.writeFileSync(`gpu/depth-${move}.json`, JSON.stringify(d)); fs.writeFileSync('out/depth-top.jpg', Buffer.from(d.L.at(-1), 'base64')); console.log('KB', Math.round(JSON.stringify(d).length / 1024)); await b.close(); srv.close();

// Contact sheet of images: node contact.mjs out/sheet.jpg <columns> <cell width> a.jpg b.jpg ...
import fs from 'node:fs'; import { chromium } from 'playwright'; const [o, n, w, ...f] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage({ viewport: { width: n * w, height: 400 } });
await p.setContent(`<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(${n},${w}px);font:14px sans-serif;color:#fff">` + f.map(x => `<div><img style="width:100%;display:block" src="data:image/jpeg;base64,${fs.readFileSync(x, 'base64')}">${x.split(/[\\/]/).pop()}</div>`).join('')); await p.screenshot({ path: o, type: 'jpeg', quality: 85, fullPage: true }); await b.close();

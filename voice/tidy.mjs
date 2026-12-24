// Cleans recorded lines: no pause longer than 0.7 s inside a line, and drops a stray sound after a long pause that is cut off by the end of the file (a real last word has silence after it).
// Usage: node voice/tidy.mjs es
import fs from 'node:fs'; const lg = process.argv[2], root = 'voice/voices/', Q = 480;
for (const ep of fs.readdirSync(root).filter(d => fs.existsSync(`${root}${d}/${lg}`))) for (const f of fs.readdirSync(`${root}${ep}/${lg}`)) {
  const file = `${root}${ep}/${lg}/${f}`, b = fs.readFileSync(file), i = b.indexOf('data') + 8, p = new Int16Array(b.buffer.slice(b.byteOffset + i, b.byteOffset + i + ((b.length - i) & ~1)));
  const lv = Array.from({ length: p.length / Q | 0 }, (_, k) => { let m = 0; for (let j = k * Q; j < (k + 1) * Q; j++) m = Math.max(m, Math.abs(p[j])); return m > 260; });
  const seg = []; let a = -1, off = 0; lv.forEach((o, k) => { if (o) { if (a < 0) a = k; off = 0; } else if (a >= 0 && ++off > 60) { seg.push([a, k - off + 1]); a = -1; } }); if (a >= 0) seg.push([a, lv.length - off]);
  let note = ''; while (seg.length > 1) { const [z, y] = seg.slice(-2); if (y[1] - y[0] < 60 && y[0] - z[1] > 80 && lv.length - y[1] < 6) { seg.pop(); note += ' tail-cut'; } else break; }
  const parts = [], gap = 65;
  seg.forEach(([x, y], k) => { const s = Math.max(0, x - 8), e = Math.min(lv.length, y + 14), q = p.slice(s * Q, e * Q); for (let j = 0; j < Q; j++) { q[j] *= j / Q; q[q.length - 1 - j] *= j / Q; } parts.push(q); if (k < seg.length - 1) parts.push(new Int16Array(Math.max(0, Math.min(gap, seg[k + 1][0] - y) - 22) * Q)); });
  const n = parts.reduce((s, q) => s + q.length, 0), o = new Int16Array(n); let at = 0; for (const q of parts) { o.set(q, at); at += q.length; }
  const cut = (p.length - n) / 48000; if (cut > 1.2 || note) console.log(ep, f, (p.length / 48000).toFixed(1), '->', (n / 48000).toFixed(1), note);
  const h = Buffer.from(b.subarray(0, i)); h.writeUInt32LE(i - 8 + o.byteLength, 4); h.writeUInt32LE(o.byteLength, i - 4); fs.writeFileSync(file, Buffer.concat([h, Buffer.from(o.buffer)]));
}

// Makes a sleep video last for hours without drawing more frames. The quiet part [A, A+P) of the finished video is repeated:
// the picture is copied (P is a multiple of the 30 s picture loop) and the sound crosses from one round to the next in X seconds.
import fs from 'node:fs'; import { spawn, execFileSync } from 'node:child_process';
export const P = 480, X = 8, TAIL = 12;               // seconds; TAIL = the fade at the end of the original, never used
export const startOf = total => Math.floor(total - TAIL - X - P);
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a], { stdio: 'inherit' });

// Sample position(s) and gains for output second t.
export function mix(t, A) { if (t < A + P) return [[t, 1]]; const u = (t - A) % P; return u < X ? [[A + u, Math.sin(u / X * Math.PI / 2)], [A + P + u, Math.cos(u / X * Math.PI / 2)]] : [[A + u, 1]]; }

export async function extend(name, total, hours) {
  const A = startOf(total), all = hours * 3600, wav = fs.readFileSync(`${name}.wav`), SR = wav.readUInt32LE(24), CH = wav.readUInt16LE(22), o = wav.indexOf('data') + 8;
  if (wav.readUInt16LE(34) !== 16) throw Error('16-bit sound expected');
  const s = new Int16Array(wav.buffer.slice(wav.byteOffset + o, wav.byteOffset + o + (wav.length - o - (wav.length - o) % 4)));
  const enc = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 's16le', '-ar', SR, '-ac', CH, '-i', '-', '-c:a', 'aac', '-b:a', '160k', `${name}.long.m4a`], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((r, j) => enc.on('close', c => c ? j(Error('sound ' + c)) : r()));
  const N = SR; for (let t = 0; t < all; t++) { const b = new Int16Array(N * CH); // one second at a time
    if (all - t > 21 && mix(t, A).length === 1) b.set(s.subarray(mix(t, A)[0][0] * N * CH, (mix(t, A)[0][0] + 1) * N * CH)); // A, P and X are whole seconds, so a second is either plain or crossing
    else for (let i = 0; i < N; i++) { const T = t + i / SR, g = Math.min(1, (all - T) / 20); for (const [p, v] of mix(T, A)) { const k = Math.round(p * SR) * CH; for (let c = 0; c < CH; c++) b[i * CH + c] = Math.max(-32768, Math.min(32767, b[i * CH + c] + s[k + c] * v * g)); } }
    if (!enc.stdin.write(Buffer.from(b.buffer))) await new Promise(r => enc.stdin.once('drain', r)); }
  enc.stdin.end(); await done;
  ff('-i', `${name}.mp4`, '-an', '-c:v', 'copy', '-f', 'segment', '-segment_times', `${A},${A + P}`, '-reset_timestamps', '1', `${name}.part%d.mp4`); // cuts at the key frames forced at A and A+P
  const list = [0, ...Array(Math.ceil((all - A) / P)).fill(1)].map(k => `file '${name.split('/').pop()}.part${k}.mp4'`).join('\n'); fs.writeFileSync(`${name}.txt`, list);
  ff('-f', 'concat', '-safe', '0', '-i', `${name}.txt`, '-i', `${name}.long.m4a`, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-t', String(all), '-movflags', '+faststart', `${name}.long.mp4`);
  fs.renameSync(`${name}.long.mp4`, `${name}.mp4`); for (const f of ['long.m4a', 'txt', 'part0.mp4', 'part1.mp4', 'part2.mp4']) fs.rmSync(`${name}.${f}`, { force: true });
  console.log(`[extended] ${name}.mp4 to ${hours} h, repeats ${P} s from ${A} s`);
}

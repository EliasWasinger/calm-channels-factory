// Shared stage: one output canvas, deterministic renderAtTime(t), and sound synthesised in code (no samples, so no licences).
export const qs = new URLSearchParams(location.search);
export const portrait = qs.get('format') === '9x16';
export const lang = qs.get('lang') || 'en';
export const W = portrait ? 1080 : 1920, H = portrait ? 1920 : 1080, SR = 48000;
export const out = document.createElement('canvas'); out.width = W; out.height = H; document.body.append(out);
export const x = out.getContext('2d');
export const SERIF = '"Noto Serif", Georgia, serif', SANS = '"Noto Sans", "Segoe UI", sans-serif';
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
export const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
export const rnd = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export const fade = (t, a, b, d = .6) => smooth((t - a) / d) * smooth((b - t) / d);
export const font = (px, weight = 400, family = SANS) => { x.font = `${weight} ${px}px ${family}`; };
export function text(s, px, py, { size = 40, weight = 400, family = SANS, color = '#000', align = 'left', alpha = 1, spacing = 0 } = {}) {
  x.save(); x.globalAlpha *= alpha; font(size, weight, family); x.fillStyle = color; x.textAlign = align; x.letterSpacing = spacing + 'px'; x.fillText(s, px, py); x.restore();
}
// Draws wrapped text and returns the y just below the last line.
export function para(s, px, py, width, o) {
  font(o.size, o.weight ?? 400, o.family ?? SANS); const lines = []; let l = '';
  for (const w of s.split(' ')) { const n = l ? l + ' ' + w : w; if (l && x.measureText(n).width > width) { lines.push(l); l = w; } else l = n; } lines.push(l);
  const lh = o.leading ?? o.size * 1.25; lines.forEach((v, i) => text(v, px, py + i * lh, o)); return py + lines.length * lh;
}
export const box = (px, py, w, h, r, fill) => { x.beginPath(); x.roundRect(px, py, w, h, r); x.fillStyle = fill; x.fill(); };

function synth(total) {
  const c = new OfflineAudioContext(2, Math.ceil(total * SR), SR), master = c.createGain(); master.connect(c.destination); const bed = c.createGain(), vox = c.createGain(); bed.connect(master); vox.connect(master); const amb = c.createGain(); amb.connect(bed);
  const n = SR * 11, nb = c.createBuffer(2, n, SR), bb = c.createBuffer(2, n, SR); // white and brown noise
  for (let ch = 0; ch < 2; ch++) { const a = nb.getChannelData(ch), b = bb.getChannelData(ch); let s = 7 + ch * 99, l = 0; for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; a[i] = s / 2147483648 - 1; l = (l + .02 * a[i]) / 1.02; b[i] = l * 3.5; } }
  const noise = (kind, vol, lo, hi, t = 0, d = total) => { const s = c.createBufferSource(); s.buffer = kind === 'brown' ? bb : nb; s.loop = true; const h = c.createBiquadFilter(), q = c.createBiquadFilter(), g = c.createGain(); h.type = 'highpass'; h.frequency.value = lo; q.type = 'lowpass'; q.frequency.value = hi; g.gain.value = vol; s.connect(h).connect(q).connect(g).connect(amb); s.start(t, rnd(t + lo) * 9); s.stop(t + d); return g; };
  const tone = (t, f, d, vol, a = .01, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(amb); o.start(t); o.stop(t + d + .02); };
  const pad = (t, d, notes, vol) => notes.forEach((f, i) => [-.6, .6].forEach(k => { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); p.pan.value = k; o.type = 'triangle'; o.frequency.value = f + k; const q = c.createBiquadFilter(); q.frequency.value = 700; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol / (i + 1.5), t + d * .4); g.gain.linearRampToValueAtTime(0, t + d); o.connect(q).connect(g).connect(p).connect(amb); o.start(t); o.stop(t + d); }));
  // Recorded music: loops with a 4 s crossfade and dips while the guide speaks.
  const talk = [];
  const music = (buf, vol, dip = .45) => { const g = c.createGain(); g.connect(bed); const X = 4, a0 = 1, step = (buf.end ?? buf.duration) - a0 - X - .5; for (let t = 0; t < total; t += step) { const s = c.createBufferSource(), f = c.createGain(); s.buffer = buf; s.connect(f).connect(g); f.gain.setValueAtTime(t ? 0 : 1, t); f.gain.linearRampToValueAtTime(1, t + X); f.gain.setValueAtTime(1, t + step); f.gain.linearRampToValueAtTime(0, t + step + X); s.start(t, a0, step + X); } bus.push([g, vol, dip]); };
  const bus = [];
  // Ambience for long videos: a pre-rendered minute repeated with an equal-power crossfade.
  const repeat = buf => { const X = 6, step = buf.duration - X, up = Float32Array.from({ length: 33 }, (_, i) => Math.sin(i / 32 * Math.PI / 2)), down = up.slice().reverse(); for (let t = 0; t < total; t += step) { const q = c.createBufferSource(), g = c.createGain(); q.buffer = buf; q.connect(g).connect(amb); if (t) g.gain.setValueCurveAtTime(up, t, X); g.gain.setValueCurveAtTime(down, t + step, X); q.start(t); } };
  const ambient = (vol, dip) => bus.push([amb, vol, dip]);
  const say = (clip, t, vol = 1) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = clip.buf; g.gain.value = vol * clip.gain; s.connect(g).connect(vox); s.start(t, clip.from, clip.dur); talk.push([t, t + clip.dur]); };
  const finish = () => { const m = []; for (const [a, b] of talk.sort((p, q) => p[0] - q[0])) { const l = m.at(-1); if (l && a - l[1] < 1.6) l[1] = Math.max(l[1], b); else m.push([a, b]); } for (const [g, vol, dip] of bus) { g.gain.setValueAtTime(vol, 0); for (const [a, b] of m) { g.gain.setValueAtTime(vol, Math.max(0, a - .5)); g.gain.linearRampToValueAtTime(vol * dip, Math.max(.05, a)); g.gain.setValueAtTime(vol * dip, b); g.gain.linearRampToValueAtTime(vol, b + 1); } } };
  return { c, master, ambient, bed, vox, talk, noise, tone, pad, music, repeat, say, finish };
}
// Everything an episode needs from disk: photos, motion frames, the guide's lines (trimmed and levelled) and its own music.
export async function assets(ep) {
  const dc = new OfflineAudioContext(2, 1, SR), audio = async u => { const r = await fetch(u); if (!r.ok) throw Error('missing ' + u); return dc.decodeAudioData(await r.arrayBuffer()); };
  const image = async u => { const r = await fetch(u); if (!r.ok) throw Error('missing ' + u); return createImageBitmap(await r.blob()); };
  // "span" is the longer of the English and Spanish take of a line: both languages share one timeline, so one video can carry two
  // audio tracks and two subtitle files.
  const all = (await (await fetch('/voice/lines.json')).json()).episodes[ep.voice], voice = {}, takes = {};
  await Promise.all(['en', 'es'].flatMap(lg => Object.keys(all[lg]).map(async k => { const lines = all[lg], buf = await audio(`/voice/voices/${ep.voice}/${lg}/${k}.wav`), d = buf.getChannelData(0); let a = 0, b = d.length - 1, e = 0, n = 0; while (a < b && Math.abs(d[a]) < .012) a++; while (b > a && Math.abs(d[b]) < .008) b--; for (let i = a; i < b; i++) if (Math.abs(d[i]) > .02) { e += d[i] * d[i]; n++; } a = Math.max(0, a - 1200); b = Math.min(d.length, b + 4800); (takes[k] ??= {})[lg] = { buf, from: a / SR, dur: (b - a) / SR, gain: .13 / Math.sqrt(e / n), text: lines[k] }; })));
  for (const [k, v] of Object.entries(takes)) voice[k] = { ...v[lang], span: Math.max(v.en.dur, v.es.dur), texts: { en: v.en.text, es: v.es.text }, durs: { en: v.en.dur, es: v.es.dur } };
  const music = await audio(`/media/music/${ep.music}.${ep.musicType || 'wav'}`); let e = 0; const m = music.getChannelData(0); for (const v of m) e += v * v; music.level = .13 / Math.sqrt(e / m.length);
  const q = SR / 2, lv = Array.from({ length: m.length / q | 0 }, (_, i) => { let v = 0; for (let k = i * q; k < (i + 1) * q; k++) v += m[k] * m[k]; return Math.sqrt(v / q); }), md = [...lv].sort((a, b) => a - b)[lv.length >> 1]; let z = lv.length - 1; while (z > 40 && lv[z] < md * .35) z--; music.end = (z + 1) / 2; // skip the fade-out when looping
  const photo = ep.photo ? await image(`/media/photo/${ep.photo}.jpg`) : null, clip = ep.clip ? await Promise.all(Array.from({ length: ep.clip.frames }, (_, i) => image(`/media/clip/${ep.clip.id}/${String(i).padStart(3, '0')}.jpg`))) : null;
  const clips = ep.clips ? Object.fromEntries(await Promise.all(Object.entries(ep.clips).map(async ([id, ranges]) => [id, Object.fromEntries(await Promise.all(ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)).map(async i => [i, await image(`/media/clip/${id}/${String(i).padStart(3, '0')}.jpg`)])))]))) : null;
  return { voice, music, photo, clip, clips };
}
// Fills the rectangle with the photo, cropped around (fx, fy) and zoomed.
export const cover = (im, px, py, w, h, zoom = 1, fx = .5, fy = .5) => { const k = Math.max(w / im.width, h / im.height) * zoom, sw = w / k, sh = h / k; x.drawImage(im, (im.width - sw) * fx, (im.height - sh) * fy, sw, sh, px, py, w, h); };
export async function ambienceMinute(world) { const s = synth(72); ambience[world](s, 72); return s.c.startRendering(); }
export const ambience = {
  rain(s, total) { s.noise('white', .1, 500, 6500); s.noise('brown', .5, 40, 420); for (let i = 0; i < total * 9; i++) s.noise('white', .02 + rnd(i + .7) ** 3 * .1, 1200 + rnd(i) * 1500, 3500 + rnd(i + .5) * 3000, rnd(i) * (total - .1), .004 + rnd(i + .2) * .01); },
  fire(s, total) { s.noise('brown', .6, 50, 500); for (let i = 0; i < total * 7; i++) { const t = rnd(i * 1.7) * (total - .1); s.noise('white', .06 + rnd(i) ** 4 * .5, 900, 5000, t, .006 + rnd(i + .3) * .02); } },
  ocean(s, total) { for (let t = -4, i = 0; t < total; t += 7.5, i++) for (const [k, lo, hi, v] of [[0, 60, 500, .5], [1, 400, 3500, .09]]) { const g = s.noise(k ? 'white' : 'brown', 0, lo, hi), a = Math.max(0, t); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + 3.6 + rnd(i)); g.gain.linearRampToValueAtTime(0, a + 10); } },
  space(s, total) { s.noise('brown', .45, 30, 220); for (let t = 0; t < total; t += 8) s.pad(t, 14, [55, 82.4, 110, 164.8], .1); },
};
const toB64 = b => new Promise(q => { const f = new FileReader(); f.onload = () => q(f.result.split(',')[1]); f.readAsDataURL(b); });
export function expose(ep, scene) {
  const { total, sound, stills, said = [], V = {} } = scene;
  // Vertical videos are often watched muted: show the spoken line when the template asks for it.
  const renderAtTime = t => { scene.renderAtTime(t); if (!scene.captions) return; const c = said.findLast(([k, a]) => t >= a - .1 && t < a + V[k].span + .5); if (c) { x.save(); x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 18; para(V[c[0]].text, W / 2, H * .72, W * .82, { size: 58, weight: 600, color: '#fff8ec', align: 'center', leading: 76 }); x.restore(); } };
  // Frames with the same key are identical: the runner draws them once. null = always draw.
  window.keys = (n, fps) => Array.from({ length: n }, (_, i) => { const t = i / fps; if (scene.captions && said.some(([k, a]) => t >= a - .2 && t < a + V[k].span + .6)) return null; return scene.key?.(t) ?? null; });
  window.cues = said.map(([k, t]) => ({ k, t, span: V[k].span, durs: V[k].durs, texts: V[k].texts }));
  const mix = async only => { const s = synth(total); if (only) s[only === 'vox' ? 'bed' : 'vox'].gain.value = 0; await sound(s); s.finish(); s.master.gain.setValueAtTime(0, 0); s.master.gain.linearRampToValueAtTime(1, 1); s.master.gain.setValueAtTime(1, total - 1.5); s.master.gain.linearRampToValueAtTime(0, total); const o = await s.c.startRendering(); o.talk = s.talk; return o; };
  // How far the voice stands above music and ambience while she speaks, and how loud the bed is on its own (dB).
  window.balance = async () => { const v = await mix('vox'), q = await mix('bed'), p = (b, w) => { let e = 0, n = 0; const d = b.getChannelData(0); for (const [f, t] of w) for (let i = f * SR | 0; i < Math.min(d.length, t * SR); i++) { e += d[i] * d[i]; n++; } return 10 * Math.log10(e / n + 1e-9); }; let last = Math.max(...v.talk.map(t => t[1])) + 1.2; return { voiceOverBed: +(p(v, v.talk) - p(q, v.talk)).toFixed(1), bedAlone: +(p(q, [[last, total - 1.5]]) - p(v, v.talk)).toFixed(1) }; };
  // One JPEG per frame: the path a cloud runner feeds to ffmpeg.
  window.frame = async t => { renderAtTime(t); return toB64(await new Promise(q => out.toBlob(q, 'image/jpeg', .93))); };
  window.thumb = async () => { scene.thumb(); return toB64(await new Promise(q => out.toBlob(q, 'image/jpeg', .93))); };
  // The full mix as 16-bit stereo WAV, for ffmpeg.
  window.wav = async () => { const b = await mix(), ch = [b.getChannelData(0), b.getChannelData(1)]; let pk = 0; for (const c of ch) for (const v of c) pk = Math.max(pk, Math.abs(v)); const n = b.length, d = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, SR, true); d.setUint32(28, SR * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 4, true); const g = .75 / pk * 32767; for (let i = 0; i < n; i++) { d.setInt16(44 + i * 4, ch[0][i] * g, true); d.setInt16(46 + i * 4, ch[1][i] * g, true); } return toB64(new Blob([d.buffer])); };
  window.record = async () => {
    const audio = await mix(); let pk = 0; for (const v of audio.getChannelData(0)) pk = Math.max(pk, Math.abs(v));
    const ac = new AudioContext({ sampleRate: SR }); await ac.resume(); const src = ac.createBufferSource(); src.buffer = audio; const g = ac.createGain(); g.gain.value = .75 / pk; const dst = ac.createMediaStreamDestination(); src.connect(g).connect(dst);
    renderAtTime(0); const rec = new MediaRecorder(new MediaStream([...out.captureStream(30).getVideoTracks(), ...dst.stream.getAudioTracks()]), { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', videoBitsPerSecond: 10e6, audioBitsPerSecond: 192e3 }), parts = []; rec.ondataavailable = e => parts.push(e.data);
    rec.start(); const t0 = ac.currentTime + .1; src.start(t0); let frames = 0, last = 0, worst = 0;
    await new Promise(res => { const f = () => { const t = ac.currentTime - t0; if (t >= total) return res(); renderAtTime(Math.max(0, t)); frames++; worst = Math.max(worst, t - last); last = t; requestAnimationFrame(f); }; f(); });
    await new Promise(r => { rec.onstop = r; rec.stop(); }); await fetch(`/${qs.get('ep')}-${lang}${portrait ? '-short' : ''}.mp4`, { method: 'POST', body: new Blob(parts) }); return { total, fps: Math.round(frames / total), worstGap: worst, peak: pk };
  };
  Object.assign(window, { renderAtTime, total, beats: stills, ready: true });
}

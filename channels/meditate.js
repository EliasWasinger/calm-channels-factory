// Guided talk template: one landscape, a slow orb, and the guide's lines with real silences between them. Used by the lessons (16:9) and the
// one-minute Shorts (9:16, spoken words on screen). Away from the titles the picture repeats exactly every LOOP seconds, so a cloud runner
// draws each distinct frame once.
import { x, W, H, portrait, SERIF, smooth, fade, text, para, cover } from '/lib/stage.js';
const LOOP = 33, BREATH = 11, cx = W / 2, cy = H * (portrait ? .4 : .5), R = portrait ? 250 : 190;
export function create(ep, A) {
  const V = A.voice, said = [], lead = ep.lead ?? 1; let t = lead; const marks = {};
  // A third value in a step makes the line wait for that second of the orb's breath (0 = starts in, BREATH / 2 = starts out).
  for (const [k, gap, at] of ep.steps) { if (at != null) t += ((at - t) % BREATH + BREATH) % BREATH; marks[k] = t; said.push([k, t]); t += V[k].span + gap; }
  const total = t + (ep.end ?? 2.5), intro = ep.intro ?? 7, outro = total - (ep.outroFor ?? 6);
  const land = t => { const p = t / LOOP * 2 * Math.PI; cover(A.photo, 0, 0, W, H, 1.07 + .025 * Math.sin(p), .5 + .05 * Math.cos(p), .5); x.fillStyle = ep.shade || 'rgba(16,22,44,.26)'; x.fillRect(0, 0, W, H); };
  // ep.follow: [line, size 0..1] pairs; the orb grows or shrinks with each spoken cue instead of breathing on its own.
  const F = ep.follow?.map(([k, v], i, l) => ({ t: marks[k], v, d: Math.min(5.5, (l[i + 1] ? marks[l[i + 1][0]] : 1e9) - marks[k]) }));
  const size = t => { if (!F) return .5 - .5 * Math.cos(t / BREATH * 2 * Math.PI); let v = .15; for (const c of F) if (t > c.t) v += (c.v - v) * smooth(Math.min(1, (t - c.t) / c.d)); return v; };
  function orb(t, a) { const v = size(t); x.save(); x.globalAlpha *= a; const r = R * (.6 + .4 * v); for (let i = 5; i >= 0; i--) { x.beginPath(); x.arc(cx, cy, r * (1 + i * .13 * (.4 + v)), 0, 7); x.fillStyle = 'rgba(255,240,224,.07)'; x.fill(); } const g = x.createRadialGradient(cx, cy - r * .3, r * .1, cx, cy, r); g.addColorStop(0, 'rgba(255,249,240,.85)'); g.addColorStop(1, 'rgba(255,224,198,.55)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.restore(); }
  const soft = (s, y, w, size, a, o = {}) => { x.save(); x.shadowColor = 'rgba(10,14,34,.75)'; x.shadowBlur = 26; const r = para(s, cx, y, w, { size, family: SERIF, color: '#fffaf2', align: 'center', alpha: a, leading: size * 1.2, ...o }); x.restore(); return r; };
  function renderAtTime(t) { land(t); const a = fade(t, .2, intro, .8), z = fade(t, outro, total + 2, .8); orb(t, 1 - Math.max(a, z)); if (a) { const y = soft(ep.title, portrait ? 640 : 430, portrait ? 920 : 1500, portrait ? 100 : 118, a); soft(ep.subtitle, y + 6, portrait ? 900 : 1300, 46, a, { family: undefined }); } if (z) soft(ep.outro, H * .45, portrait ? 860 : 1500, portrait ? 84 : 92, z); }
  return { total, said, V, captions: portrait, stills: [3, marks[ep.steps[Math.min(4, ep.steps.length - 1)][0]] + 1.5, total - 3], renderAtTime,
    key: t => !F && t > intro + .1 && t < outro - .1 ? 'L' + Math.round(t % LOOP * 240) : null,
    sound(s) { s.music(A.music, A.music.level * (ep.musicVol ?? .4), .5); said.forEach(([k, t]) => s.say(V[k], t, .92)); },
    thumb() { land(4); const g = x.createLinearGradient(0, 0, W * .7, 0); g.addColorStop(0, 'rgba(10,16,38,.72)'); g.addColorStop(1, 'rgba(10,16,38,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); const y = para(ep.thumb[0], 100, 380, 1100, { size: 172, weight: 600, family: SERIF, color: '#fffaf2', leading: 182 }); text(ep.thumb[1], 106, y - 14, { size: 76, weight: 600, color: '#ffd9b0' }); } };
}

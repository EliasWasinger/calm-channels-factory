// Meditation template: a real-looking dusk landscape, one breathing circle, and a guide who counts each breath.
import { x, W, H, portrait, SERIF, smooth, fade, text, para, cover } from '/lib/stage.js';
const cx = W / 2, cy = portrait ? H * .44 : H * .47, R = portrait ? 300 : 230, TICK = 1.15;
export function create(ep, A) {
  const { inhale, exhale, counted, free } = ep.breath, V = A.voice, cyc = (inhale + exhale) * TICK, said = [], say = (k, t) => { said.push([k, t]); return t + V[k].span; };
  const tReady = say('intro', .8) + .8, t1 = say('ready', tReady) + 1.2, n = counted + free, t2 = t1 + cyc * n;
  for (let i = 0; i < n; i++) { const a = t1 + i * cyc, b = a + inhale * TICK; say('in', a); say('out', b); if (i < counted) { for (let k = 2; k <= inhale; k++) say('c' + k, a + (k - 1) * TICK + .12); for (let k = 2; k <= exhale; k++) say('c' + k, b + (k - 1) * TICK + .12); } else if (V['w' + (i - counted + 1)]) say('w' + (i - counted + 1), b + V.out.span + .7); }
  const total = say('outro', t2 + .6) + 2.5;
  const land = t => { cover(A.photo, 0, 0, W, H, 1.06 + .05 * t / total, .5 + .1 * Math.sin(t * .02), .5); x.fillStyle = 'rgba(24,18,44,.22)'; x.fillRect(0, 0, W, H); };
  function orb(v, a) { x.save(); x.globalAlpha *= a; const r = R * (.55 + .45 * v); for (let i = 4; i >= 0; i--) { x.beginPath(); x.arc(cx, cy, r * (1 + i * .16 * v + i * .04), 0, 7); x.fillStyle = `rgba(255,232,214,${.06 + (4 - i) * .012})`; x.fill(); } const g = x.createRadialGradient(cx, cy - r * .3, r * .1, cx, cy, r); g.addColorStop(0, 'rgba(255,246,236,.92)'); g.addColorStop(1, 'rgba(250,212,190,.78)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R * 1.72, 0, 7); x.stroke(); x.restore(); }
  const soft = (s, y, w, size, a, o = {}) => { x.save(); x.shadowColor = 'rgba(20,10,40,.65)'; x.shadowBlur = 22; const r = para(s, cx, y, w, { size, family: SERIF, color: '#fff8f0', align: 'center', alpha: a, leading: size * 1.2, ...o }); x.restore(); return r; };
  function renderAtTime(t) {
    land(t);
    if (t < t1) { const a = fade(t, -.6, tReady, .8), b = fade(t, tReady, t1, .8); const y = soft(ep.title, portrait ? 700 : 440, portrait ? 900 : 1500, portrait ? 104 : 116, a); soft(ep.subtitle, y, 1100, 42, a); orb(0, b); }
    else if (t < t2) { const c = t - t1, i = Math.floor(c / cyc), f = (c - i * cyc) / TICK, inn = f < inhale, v = inn ? smooth(f / inhale) : 1 - smooth((f - inhale) / exhale), a = fade(t, t1 - 1, t2, .8), k = Math.floor(inn ? f : f - inhale) + 1; orb(v, a); soft(inn ? ep.in : ep.out, portrait ? 270 : 88, W, portrait ? 104 : 72, a); text(String(k), cx, cy + (portrait ? 58 : 46), { size: portrait ? 165 : 130, family: SERIF, color: '#5a3658', align: 'center', alpha: a }); const w = V['w' + (i - counted + 1)]; if (w) soft(w.text, portrait ? 1530 : 965, portrait ? 860 : 1400, portrait ? 56 : 48, fade(f, inhale + .8, inhale + exhale, .6) * a); }
    else soft(ep.outro, H * .45, portrait ? 860 : 1500, portrait ? 88 : 96, fade(t, t2, total + 2, .8));
  }
  return { total, renderAtTime, said, V, stills: [2.5, t1 + inhale * TICK - .2, t1 + cyc * (counted + 1) - 2.5], sound(s) { s.music(A.music, A.music.level * .42, .5); said.forEach(([k, t]) => s.say(V[k], t, .9)); },
    thumb() { land(3); x.save(); x.translate(500, 0); orb(1, 1); x.restore(); x.shadowColor = 'rgba(20,10,40,.7)'; x.shadowBlur = 30; const y = para(ep.thumb[0], 100, 400, 960, { size: 168, weight: 600, family: SERIF, color: '#fff8f0', leading: 178 }); text(ep.thumb[1], 106, y - 20, { size: 72, weight: 600, color: '#ffe0cb' }); x.shadowBlur = 0; } };
}

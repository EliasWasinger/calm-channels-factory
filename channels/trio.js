// Short template: three seated leg moves in about 30 s. Full-screen person who moves from the first frame, the working muscle drawn on the leg.
import { x, W, H, SANS, clamp, smooth, fade, text, para, box } from '/lib/stage.js'; import { jointPath } from '/lib/figure.js';
const C = { ink: '#12302f', coral: '#ff5a3c', cream: '#fff8ec' }, P = { x: -96, y: 230, s: 1480 }, LEG = 2.7;
const wave = (t, d, up, hold) => smooth(t / up) * (1 - smooth((t - up - hold) / (d - up - hold)));
const path = { march: ['L', 'R'].map(s => ['th', 'kn', 'an'].map(j => jointPath('march', s, j, 26))), ankle: ['L', 'R'].map(s => ['th', 'kn', 'an'].map(j => jointPath('anklefull', s, j, 40))) };
export function create(ep, A) {
  const V = A.voice, said = [], say = (k, t) => { said.push([k, t]); return t + V[k].span; };
  const i1 = say('intro', .25) + .35, a1 = i1;
  const h = say('hold', say('m1', a1) + .5), a2 = LEG * Math.ceil((h + .1) / LEG), D2 = 3.6, a3 = a2 + 2 * D2; say('m2', a2 + .1); say('m3', a3 + .1);
  const TOES = [[0, 0], [1, 11], [1.7, 18], [2.6, 28], [3.5, 18], [4.4, 28], [5.3, 18], [6.2, 28], [7.3, 40]], a4 = a3 + 7.4, total = Math.max(say('outro', a4 + .1) + .9, a4 + LEG * 1.5);
  // What is on screen at time t: clip, frame, side, how hard the muscle works.
  const shot = t => {
    if (t < a2 || t >= a4) { const q = t < a2 ? t : t - a4, n = Math.floor(q / LEG) % 2, u = wave(q % LEG, LEG, 1.15, .25); return { clip: 'march', f: (n ? 41 : 0) + 26 * u, side: n, u, j: 26 * u, m: 0 }; }
    if (t < a3) { const n = Math.floor((t - a2) / D2) % 2, u = wave((t - a2) % D2, D2, 1.3, .7); return { clip: 'ankle', f: n * 41 + 11 * u, side: n, u, j: 11 * u, m: 0 }; }
    const q = t - a3; let i = TOES.length - 2; while (i && q < TOES[i][0]) i--; const [t0, f0] = TOES[i], [t1, f1] = TOES[i + 1], f = f0 + (f1 - f0) * smooth((q - t0) / (t1 - t0)); return { clip: 'ankle', f, side: 0, u: f > 11 && f < 29 ? clamp((f - 15) / 12, .15, 1) : 0, j: f, m: 1 };
  };
  const frame = (im, a) => { x.save(); x.globalAlpha *= a; x.drawImage(im, 0, 0, im.width, 3, 0 + P.x, 0, P.s, P.y + 2); x.drawImage(im, P.x, P.y, P.s, P.s); const b = P.y + P.s, n = H - b, k = im.height * .07; /* only bare floor, never the shoes */ x.translate(0, b); x.scale(1, -1); x.drawImage(im, 0, im.height - k, im.width, k, P.x, -n, P.s, n + 2); x.restore(); };
  // A spindle of muscle fibres between two joints, brighter while it works.
  const muscle = s => { if (s.u < .04) return; const J = path[s.clip][s.side], i = Math.floor(s.j), k = s.j - i, pt = n => { const a = J[n][Math.min(i, J[n].length - 1)], b = J[n][Math.min(i + 1, J[n].length - 1)]; return [P.x + (a[0] + (b[0] - a[0]) * k) * P.s, P.y + (a[1] + (b[1] - a[1]) * k) * P.s]; }, [p, q] = s.m ? [pt(1), pt(2)] : [pt(0), pt(1)], L = Math.hypot(q[0] - p[0], q[1] - p[1]), w = s.m ? 27 : 44, x0 = L * (s.m ? .04 : .1), x1 = L * (s.m ? .74 : 1), up = s.m ? -.12 : -.2;
    x.save(); x.globalAlpha *= smooth(s.u * 1.6) * .82; x.translate(...p); x.rotate(Math.atan2(q[1] - p[1], q[0] - p[0])); x.translate(0, w * up * -1 * (s.side ? 1 : 1)); const body = () => { x.beginPath(); x.moveTo(x0, 0); x.bezierCurveTo(x0 + (x1 - x0) * .12, -w, x0 + (x1 - x0) * .55, -w, x1, 0); x.bezierCurveTo(x0 + (x1 - x0) * .55, w, x0 + (x1 - x0) * .12, w, x0, 0); };
    x.shadowColor = 'rgba(255,90,60,.9)'; x.shadowBlur = 46; x.filter = 'blur(2.5px)'; const g = x.createLinearGradient(0, -w, 0, w); g.addColorStop(0, '#ff8d6b'); g.addColorStop(.5, '#e0412a'); g.addColorStop(1, '#a92417'); x.fillStyle = g; body(); x.fill(); x.shadowBlur = 0; x.filter = 'blur(1px)'; x.clip(); x.lineWidth = 2.5; for (let n = -5; n <= 5; n++) { x.strokeStyle = n % 2 ? 'rgba(255,205,185,.55)' : 'rgba(110,15,10,.35)'; const v = n / 5.5 * w; x.beginPath(); x.moveTo(x0, 0); x.bezierCurveTo(x0 + (x1 - x0) * .12, v, x0 + (x1 - x0) * .55, v, x1, 0); x.stroke(); } x.restore(); };
  const person = (t, a = 1) => { const s = shot(t), im = A.clips[s.clip + '-x4'], f = s.f * 4, i = Math.floor(f), k = f - i; frame(im[i], a); if (k > .03 && im[i + 1]) frame(im[i + 1], a * k); x.save(); x.globalAlpha *= a; muscle(s); x.restore(); };
  const label = (s, py, size, o = {}) => { x.font = `800 ${size}px ${SANS}`; const w = Math.min(980, x.measureText(s).width); x.save(); x.shadowColor = 'rgba(0,0,0,.3)'; x.shadowBlur = 24; box(W / 2 - w / 2 - 38, py - size * .98, w + 76, size * 1.4, 26, o.bg ?? C.cream); x.restore(); text(s, W / 2, py, { size, weight: 800, color: o.color ?? C.ink, align: 'center' }); };
  function renderAtTime(t) {
    person(t); for (const c of [a2, a4]) if (t >= c && t < c + .3) person(c - .001, 1 - (t - c) / .3); // soft cut between the two clips
    const n = t < a1 ? -1 : t < a2 ? 0 : t < a3 ? 1 : t < a4 ? 2 : 3, start = [0, a1, a2, a3, a4][n + 1], end = [a1, a2, a3, a4, total + 1][n + 1]; x.save(); x.globalAlpha = t < .3 ? 1 : fade(t, start, end, .22);
    if (n < 0 || n === 3) { const [a, b] = n < 0 ? ep.hook : ep.outro; label(a, 220, 92, { bg: C.coral, color: '#fff' }); label(b, 356, 62); }
    else { label(ep.moves[n], 250, 74); x.beginPath(); x.arc(W / 2, 118, 62, 0, 7); x.fillStyle = C.coral; x.fill(); text(String(n + 1), W / 2, 146, { size: 80, weight: 800, color: '#fff', align: 'center' }); label(ep.muscles[n], 352, 40, { bg: 'rgba(18,48,47,.88)', color: '#ffd9c9' }); }
    x.restore();
    x.save(); x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 10; if (n === 0) text(ep.note, W / 2, 1632, { size: 42, weight: 700, color: '#fff', align: 'center', alpha: fade(t, a1 + .2, a2, .3) }); text(ep.credit, W / 2, 1680, { size: 23, weight: 600, color: '#fff', align: 'center', alpha: .9 }); x.restore();
    [a2, a3, a4].forEach((e, i) => { const s = [a1, a2, a3][i]; box(60 + i * 326, 24, 308, 12, 6, 'rgba(255,255,255,.55)'); const v = clamp((t - s) / (e - s)); if (v > 0) box(60 + i * 326, 24, Math.max(12, 308 * v), 12, 6, C.coral); });
  }
  return { total, renderAtTime, said, V, stills: [.02, 1.2, a1 + 1.5, a2 - 1.5, a2 + 1.6, a2 + D2 + 1.6, a3 + 1.7, a3 + 2.6, a4 + .15, a4 + 1.3], sound(s) { s.music(A.music, A.music.level * .5); said.forEach(([k, t]) => s.say(V[k], t)); }, thumb() { renderAtTime(1.2); } };
}

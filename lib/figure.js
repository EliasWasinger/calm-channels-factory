// Our own posed figure: exact joint angles. It guides the realistic person (depth maps) and tells the template where the knee travels.
import * as T from 'three'; const C = { coral: '#e8694a' }, D = Math.PI / 180;
const R = { x: 0, y: 0, w: 640, h: 640 };
const gl = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setSize(R.w, R.h, false); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
const mat = (c, r = .8) => new T.MeshStandardMaterial({ color: c, roughness: r });
const mesh = (g, m, px = 0, py = 0, pz = 0) => { const o = new T.Mesh(g, m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; return o; };
const ball = (m, sx, sy, sz, ...p) => { const o = mesh(new T.SphereGeometry(1, 40, 28), m, ...p); o.scale.set(sx, sy, sz); return o; };
const lathe = (pts, m) => mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(Math.max(0, p[0]), p[1])), 48), m);
// Rounded, tapered limb that hangs from its joint at the origin.
const limb = (r1, r2, len, m) => { const p = []; for (let i = 0; i <= 10; i++) { const a = (i / 10 - 1) * Math.PI / 2; p.push([r2 * Math.cos(a), -len + r2 * Math.sin(a)]); } for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI / 2; p.push([r1 * Math.cos(a), r1 * Math.sin(a)]); } return lathe(p, m); };
const group = (parent, px, py, pz) => { const g = new T.Group(); g.position.set(px, py, pz); parent.add(g); return g; };

function figure() {
  const skin = mat('#e3b596', .7), shirt = mat('#2f8f8b'), hair = mat('#c9c7c4', .9), shoe = mat('#f4f1ea'), sole = mat('#d9694c'), root = new T.Group(), J = { root };
  const shins = { L: mat('#34495e'), R: mat('#34495e') }, pants = { L: mat('#34495e'), R: mat('#34495e') }, hip = group(root, 0, .55, 0); J.hip = hip;
  hip.add(ball(mat('#34495e'), .165, .105, .125));
  const chest = group(hip, 0, .05, 0); J.chest = chest;
  const prof = new T.SplineCurve([[.13, -.07], [.158, -.03], [.15, .08], [.155, .2], [.176, .32], [.176, .4], [.125, .45], [.05, .475], [0, .478]].map(p => new T.Vector2(...p))).getPoints(48).map(p => [p.x, p.y]);
  const torso = lathe(prof, shirt); torso.scale.z = .68; chest.add(torso);
  const neck = group(chest, 0, .45, 0); J.neck = neck; neck.add(mesh(new T.CylinderGeometry(.045, .052, .14, 24), skin, 0, .04, .005));
  const head = group(neck, 0, .15, .015); J.head = head; head.add(ball(skin, .088, .115, .1), ball(hair, .098, .108, .1, 0, .03, -.022), ball(hair, .05, .05, .05, 0, .1, -.1), ball(skin, .013, .018, .016, 0, -.012, .1));
  for (const s of [-1, 1]) { head.add(ball(mat('#33383a', .4), .0085, .011, .006, s * .034, .012, .093), ball(skin, .016, .026, .014, s * .09, -.005, 0)) ; }
  const smile = mesh(new T.TorusGeometry(.024, .0032, 8, 20, Math.PI * .7), mat('#a8533f'), 0, -.038, .088); smile.rotation.z = Math.PI * 1.15; head.add(smile);
  for (const [k, s] of [['L', 1], ['R', -1]]) {
    const sh = group(chest, s * .163, .392, 0); sh.add(limb(.054, .05, .13, shirt), limb(.043, .036, .27, skin)); J['sh' + k] = sh;
    const el = group(sh, 0, -.27, 0); el.add(limb(.037, .026, .235, skin), ball(skin, .024, .05, .034, 0, -.28, .005)); J['el' + k] = el;
    const th = group(hip, s * .088, -.02, 0); th.add(limb(.086, .06, .42, pants[k])); J['th' + k] = th;
    const kn = group(th, 0, -.42, 0); kn.add(limb(.059, .04, .4, shins[k])); J['kn' + k] = kn;
    const an = group(kn, 0, -.41, 0); an.add(ball(skin, .036, .05, .04, 0, 0, 0), ball(shoe, .047, .045, .115, 0, -.035, .055), ball(sole, .05, .016, .12, 0, -.066, .055)); J['an' + k] = an;
  }
  J.pants = pants; J.shins = shins; return J;
}
function chair() {
  const g = new T.Group(), wood = mat('#c08a55', .7), seat = mat('#e9d3ad', .9); g.add(mesh(new T.BoxGeometry(.47, .035, .46), wood, 0, .42, -.06), ball(seat, .225, .03, .215, 0, .44, -.06));
  for (const sx of [-1, 1]) { for (const z of [.13, -.26]) g.add(mesh(new T.CylinderGeometry(.018, .014, .42, 16), wood, sx * .2, .21, z)); g.add(mesh(new T.CylinderGeometry(.017, .018, .52, 16), wood, sx * .2, .68, -.275)); }
  for (const y of [.68, .8, .91]) g.add(mesh(new T.BoxGeometry(.42, .055, .02), wood, 0, y, -.275)); return g;
}
const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, R.w / R.h, .1, 20), J = figure(); scene.add(J.root, chair());
cam.position.set(2.35, 1.35, 2.35); cam.lookAt(.02, .68, .12); cam.updateMatrixWorld();
scene.add(new T.HemisphereLight('#fff8ea', '#c9b79a', 2.1)); const sun = new T.DirectionalLight('#fff1d8', 2.6); sun.position.set(1.4, 3.4, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.8, bottom: -1 }); scene.add(sun);
const floor = new T.Mesh(new T.PlaneGeometry(9, 9), new T.ShadowMaterial({ opacity: .2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

// Poses are joint angles in degrees. "seated" is the base; each move returns the changes for progress u in 0..1.
const seated = { hipY: .55, lean: 2, twist: 0, headY: 0, thL: -88, thR: -88, knL: 88, knR: 88, anL: 0, anR: 0, shL: [3, 9], shR: [3, 9], elL: -8, elR: -8 };
const moves = {
  march: (s, u) => ({ ['th' + s]: -88 - 27 * u, ['kn' + s]: 88 + 25 * u }),
  ankle: (s, u, up) => ({ ['th' + s]: -92, ['kn' + s]: 6, ['an' + s]: up ? -22 * u : 42 * u }),
  twist: (s, u) => ({ twist: (s === 'L' ? 1 : -1) * 38 * u, crossed: true }),
  neck: (s, u) => ({ headY: (s === 'L' ? 1 : -1) * 55 * u }),
  // NHS ankle stretch: straighten one leg off the floor, toes away, toes back, lower. u runs through the whole sequence.
  anklefull: (s, u) => { const k = (a, b) => { const v = Math.min(1, Math.max(0, (u - a) / (b - a))); return v * v * (3 - 2 * v); }, out = k(0, .28) - k(.8, 1); return { ['th' + s]: -88 - 6 * out, ['kn' + s]: 88 - 82 * out, ['an' + s]: 38 * k(.28, .46) - 60 * k(.46, .7) + 22 * k(.7, .85) }; },
  // NHS chest stretch: away from the chair back, arms out to the side, chest forward and up.
  chest: (s, u) => ({ lean: 6 - 10 * u, shL: [3 + 12 * u, 9 + 71 * u], shR: [3 + 12 * u, 9 + 71 * u], elL: -8 + 4 * u, elR: -8 + 4 * u }),
  idle: () => ({}),
};
// Bends one arm so the hand reaches a point of the chest (two-bone solution, elbow pointing down and forward).
const DOWN = new T.Vector3(0, -1, 0), UP = .27, FORE = .28;
function handTo(k, s, hand) {
  const sh = new T.Vector3(s * .163, .392, 0), d = hand.clone().sub(sh), n = Math.min(d.length(), UP + FORE - .005), dir = d.normalize(), a = (UP * UP - FORE * FORE + n * n) / (2 * n), h = Math.sqrt(Math.max(0, UP * UP - a * a));
  const pole = new T.Vector3(s * .25, -1, .45); pole.addScaledVector(dir, -pole.dot(dir)).normalize(); const elbow = dir.clone().multiplyScalar(a).addScaledVector(pole, h), q = new T.Quaternion().setFromUnitVectors(DOWN, elbow.clone().normalize());
  J['sh' + k].quaternion.copy(q); const fore = dir.clone().multiplyScalar(n).sub(elbow).normalize().applyQuaternion(q.clone().invert()); J['el' + k].quaternion.setFromUnitVectors(DOWN, fore);
}
function pose(p, t) {
  J.hip.position.y = p.hipY; const br = Math.sin(t * 1.6) * .006; J.chest.scale.set(1 + br * .5, 1 + br * .3, 1 + br); J.chest.rotation.set(p.lean * D, p.twist * D, 0); J.neck.rotation.y = p.headY * D;
  for (const [k, s] of [['L', 1], ['R', -1]]) { J['sh' + k].rotation.set(p['sh' + k][0] * D, 0, s * p['sh' + k][1] * D); J['el' + k].rotation.set(p['el' + k] * D, 0, 0); if (p.crossed) handTo(k, s, new T.Vector3(-s * .125, .375, k === 'L' ? .15 : .185)); J['th' + k].rotation.x = p['th' + k] * D; J['kn' + k].rotation.x = p['kn' + k] * D; J['an' + k].rotation.x = p['an' + k] * D; }
}
const project = v => { v.project(cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; };
const jointAt = n => project(J[n].getWorldPosition(new T.Vector3()));

// Where a joint is on the square picture (0..1), for progress u of a move.
export function jointPath(move, side, joint, n = 14) { return Array.from({ length: n + 1 }, (_, i) => { pose({ ...seated, ...moves[move](side, i / n, true) }, 0); J.root.updateMatrixWorld(true); return jointAt(joint + side); }); }

// Depth map (near = white) of a pose, 640x640. It drives the photoreal person, so the joint angles stay exactly ours.
// part: 'figure' (person and chair on black) or 'room' (wall and floor only); the job joins them, nearest wins, so the room stays smooth.
export function depthMap(move, side, u, part) {
  pose({ ...seated, ...moves[move](side, u, true) }, 0);
  const m = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: 'varying float d; void main(){vec4 p=modelViewMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float d; void main(){float v=clamp((5.6-d)/(5.6-2.5),0.,1.); gl_FragColor=vec4(vec3(pow(v,1.15)),1.);}' });
  const wall = new T.Mesh(new T.PlaneGeometry(14, 8)); wall.position.set(-1.5, 2, -1.5); wall.rotation.y = Math.PI / 4; scene.add(wall); if (part === 'figure') wall.visible = floor.visible = false; const things = scene.children.filter(o => o.isGroup); if (part === 'room') things.forEach(o => { o.visible = false; });
  const size = gl.getSize(new T.Vector2()), a = cam.aspect; gl.setSize(640, 640, false); cam.aspect = 1; cam.updateProjectionMatrix(); scene.overrideMaterial = m; gl.outputColorSpace = T.LinearSRGBColorSpace; gl.setClearColor(0, 1); gl.render(scene, cam);
  const url = gl.domElement.toDataURL(part ? 'image/png' : 'image/jpeg', .9);
  floor.visible = true; things.forEach(o => { o.visible = true; }); scene.overrideMaterial = null; scene.remove(wall); gl.outputColorSpace = T.SRGBColorSpace; gl.setClearColor(0, 0); gl.setSize(size.x, size.y, false); cam.aspect = a; cam.updateProjectionMatrix(); return url.split(',')[1];
}

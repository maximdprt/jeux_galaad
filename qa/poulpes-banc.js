// Banc d'essai de l'animation des poulpes : photographie des suites d'images et mesure prises et appuis.
// Piloté par qa/poulpes.mjs ; expose window.banc.
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {loadFleet} from '../src/game/fleet.js';
import {OctopusModel} from '../src/game/octopusModel.js';
import {relativeMatrix} from '../src/game/poulpe.js';
import {CREW} from '../src/game/crew.js';

await loadFleet();
const TAU = Math.PI * 2;
const W = 300, H = 270, DT = 1 / 60;
const renderer = new T.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setSize(W, H);
renderer.toneMapping = T.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new T.Scene();
scene.background = new T.Color(0x16425f);
scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = .55;
const sun = new T.DirectionalLight(0xfff2e0, 2.6); sun.position.set(2, 5, 3); scene.add(sun, new T.HemisphereLight(0xbfe6ff, 0x24506a, 1.4));
const grid = new T.GridHelper(80, 160, 0x9fdcff, 0x2f6d8d);
const floor = new T.Mesh(new T.PlaneGeometry(80, 80), new T.MeshStandardMaterial({color: 0x1d5474, roughness: .9})); floor.rotation.x = -Math.PI / 2; floor.position.y = -.004;
const wall = new T.Mesh(new T.BoxGeometry(12, 5, .1), new T.MeshStandardMaterial({color: 0x2b6a8a, transparent: true, opacity: .35})); wall.visible = false;
scene.add(grid, floor, wall);
const camera = new T.PerspectiveCamera(30, W / H, .1, 100);

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const Y = .55, UP = V(0, 1, 0);
const flat = a => V(Math.sin(a), 0, -Math.cos(a)); // 0 = devant
const E = (t, a = 0, b = 1) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/* Une action : durée (s), pas entre deux photos, déplacement p(t) depuis l'origine, état s(t), évènements. Le regard est -Z. */
const fall = (v, g = 24) => t => Math.max(0, v * t - g * t * t / 2);
const jumpY = fall(9);
const move = (id, dur, p, extra = {}) => ({dur: dur + .25, lead: .4, shots: [0, .12, .3, .5, .7, .88, 1, 1.25].map(k => k * dur), p,
  s: t => ({grounded: true, move: t >= 0 && t < dur ? {id, t: t / dur, dir: extra.dir || V(0, 0, -1), side: extra.side ?? 1, phase: extra.phase ? extra.phase(t / dur) : 0} : null, ...(extra.s ? extra.s(t, dur) : {})}), ...extra.o});
const air = (t, d) => ({grounded: t < 0 || t >= d});
const ACTIONS = {
  repos: {lead: 1, shots: [0, .4, .8, 1.2, 1.6, 2, 2.4, 2.8], p: () => V()},
  course: {lead: 1.2, shots: [0, .06, .12, .18, .24, .3, .36, .42], p: t => V(0, 0, -7.8 * t), speed: 1},
  marche: {lead: 1.2, shots: [0, .1, .2, .3, .4, .5, .6, .7], p: t => V(0, 0, -2.6 * t)},
  chasse: {lead: 1.2, shots: [0, .06, .12, .18, .24, .3, .36, .42], p: t => V(6.5 * t, 0, 0), cam: 'avant'},
  recul: {lead: 1.2, shots: [0, .06, .12, .18, .24, .3, .36, .42], p: t => V(0, 0, 6 * t)},
  depart: {lead: .5, shots: [0, .06, .14, .22, .4, .8, .9, 1.05], p: t => V(0, 0, t < 0 ? 0 : t < .8 ? -7.8 * (t - .1 * (1 - Math.exp(-t * 10))) : -7.8 * (.7 + .05 * (1 - Math.exp(-(t - .8) * 16))))},
  saut: {lead: .6, shots: [0, .05, .12, .24, .42, .6, .74, .77, .82, .95], p: t => V(0, t > 0 ? jumpY(t) : 0, -3 * Math.min(Math.max(t, -.6), .75)), s: t => ({grounded: t <= 0 || t >= .75})},
  tir: {lead: .8, shots: [0, .035, .065, .1, .145, .22, .26, .4], p: () => V(), fire: [0, .22]},
  touche: {lead: .8, shots: [0, .03, .06, .1, .15, .22, .3, .4], p: () => V(), hit: [0]},
  ko: {lead: .8, shots: [0, .04, .08, .14, .2, .27, .31, .34, .4, .47], p: () => V(), die: 0},
  retour: {lead: 0, shots: [.02, .07, .12, .18, .25, .33, .5, .9], p: () => V(), s: () => ({protect: true, grounded: true}), revive: 0},
  grappin: {lead: .5, shots: [0, .06, .14, .24, .36, .48, .56, .7], p: t => V(0, 6 * E(t, .08, .6) ** 2 * .6, -7 * E(t, .08, .6) ** 1.6), s: t => ({grounded: t < .08, hook: t >= 0 && t < .6}), hookAt: V(0, 5, -9)},
  regard: {lead: .8, shots: [0, .3, .6, .9, 1.2, 1.5, 1.8, 2.1], p: () => V(), look: t => { const a = Math.sin(t * 2.2) * .9; return V(0, Math.sin(a), -Math.cos(a)); }},
  tourne: {lead: .5, shots: [0, .15, .3, .45, .6, .8, 1, 1.3], p: () => V(), look: t => flat(Math.min(Math.max(t, 0), 1) * 3)},
  'volt-a': move('volt-a', .19 * 2, t => V(3 * E(t, 0, .38), 0, 0), {dir: V(1, 0, 0), o: {cam: 'avant'}}),
  'volt-b': move('volt-b', .5, t => V(0, 1.1 * Math.sin(Math.PI * E(t, .05, .5)), t < .32 ? -4 * E(t, 0, .32) : -4 + 2 * E(t, .32, .5)), {phase: k => k > .64 ? 1 : 0, s: air}),
  'volt-c': move('volt-c', .42, t => V(1.2 * Math.sin(E(t, 0, .42) * TAU), 0, -4 * E(t, 0, .42)), {o: {cam: 'dos'}}),
  'perle-a': move('perle-a', .4, t => V(0, 0, -4 * E(t, 0, .4))),
  'perle-b': move('perle-b', .95, t => V(0, t < .35 ? 2.8 * Math.sin(E(t, .04, .35) * Math.PI / 2) : 2.8 * (1 - E(t, .4, .95)), -1.5 * E(t, 0, .95)), {s: air}),
  'perle-c': move('perle-c', 1, t => V(1.5 * E(t) ** 2, 0, -9 * E(t))),
  'atlas-a': move('atlas-a', .46, t => V(0, 0, -5 * E(t, .03, .4))),
  'atlas-b': move('atlas-b', .5, t => V(0, 2 * (1 - E(t, .08, .33)), -2.2 * E(t, .08, .33) - 1 * E(t, .33, .5)), {s: (t, d) => ({grounded: t >= .33})}),
  'atlas-c': move('atlas-c', .5, t => V(0, 3 * E(t, .06, .4), -.9 * E(t, .36, .5)), {s: t => ({grounded: t < .05 || t >= .5})}),
  'nimbus-a': move('nimbus-a', .4, t => V(4 * E(t, 0, .4), 2, 0), {dir: V(1, 0, 0), s: () => ({grounded: false}), o: {cam: 'avant'}}),
  'nimbus-b': move('nimbus-b', .6, t => V(0, 4.6 * Math.sin(E(t, .05, .6) * Math.PI / 2), 0), {s: () => ({grounded: false})}),
  'nimbus-c': move('nimbus-c', 1.1, t => V(0, 2.2 - 1 * E(t, 0, 1.1), -6 * E(t, 0, 1.1)), {s: () => ({grounded: false})}),
  'raja-a': move('raja-a', .4, t => { const a = E(t, 0, .4) * 1.92; return V(2.5 * Math.sin(a), 0, -2.5 + 2.5 * Math.cos(a)); }, {dir: V(1, 0, 0), o: {cam: 'avant', look: t => flat(-E(t, 0, .4) * 1.92)}}),
  'raja-b': move('raja-b', .45, t => V(-1 * E(t, 0, .13) + 2.5 * E(t, .16, .4), 0, -2.5 * E(t, .16, .4)), {dir: V(.7, 0, -.7), o: {cam: 'avant'}}),
  'raja-c': move('raja-c', .85, t => V(.1, 1.3 * Math.sin(Math.PI * E(t, 0, .8)), -6 * E(t)), {side: 1, s: t => ({grounded: t < .05}), o: {cam: 'dos'}}),
};

const models = new Map();
function actor(hero, weapon, skin = 0) {
  let m = models.get(hero);
  if (!m) { m = new OctopusModel('#ff7a2e', '', weapon, skin); m.setHero(hero); scene.add(m.root); models.set(hero, m); }
  for (const o of models.values()) o.root.visible = o === m;
  m.setWeaponType(weapon, skin);
  return m;
}

/** Joue une action et appelle onStep(t, modèle) après chaque pas. */
function play(hero, weapon, name, onStep, dt = DT) {
  const a = ACTIONS[name], m = actor(hero, weapon);
  m.revive(); m.avatar.setDistance(5);
  m.avatar.spawnT = name === 'retour' ? 0 : 9;
  const end = a.shots.at(-1) + dt;
  const fired = new Set();
  const once = (k, t, at, f) => { if (t >= at - 1e-6 && !fired.has(k + at)) { fired.add(k + at); f(); } };
  const pos = V();
  for (let t = -a.lead; t <= end; t += dt) {
    if (Math.abs(t) < dt / 2) t = 0;
    for (const f of a.fire || []) once('f', t, f, () => m.fire(weapon));
    for (const f of a.hit || []) once('h', t, f, () => m.hit());
    if (a.die !== undefined) once('d', t, a.die, () => m.die(V(0, 0, 1)));
    pos.copy(a.p(t)); pos.y += Y;
    const look = a.look ? a.look(t) : V(0, 0, -1);
    const state = {grounded: true, speed: 0, charge: 0, ...(a.s ? a.s(t) : {})};
    if (state.hook) m.ropeOrigin(V().copy(pos), a.hookAt);
    m.update(dt, pos, UP, look, state);
    scene.updateMatrixWorld();
    onStep(t, m, state);
  }
}

const VIEWS = {cote: [3.7, .75, -1.5], avant: [1.7, .9, -3.9], dos: [1.3, 1.5, 3.8], trois: [2.7, .8, -2.7], main: [2.2, -.1, -2.4], gauche: [-2.9, .5, -2.4], face: [.4, .3, -4]};
function shoot(m, view, zoom = 1) {
  const [x, y, z] = VIEWS[view], p = m.root.position;
  camera.position.set(p.x + x * zoom, Math.max(.25, p.y + y * zoom), p.z + z * zoom);
  camera.lookAt(p.x, p.y + .02, p.z);
  grid.position.set(0, 0, 0);
  renderer.render(scene, camera);
  return renderer.domElement;
}

/** Planche : une ligne par action, les poses côte à côte. */
function strips(hero, weapon, names, view, zoom) {
  const cols = Math.max(...names.map(n => ACTIONS[n].shots.length));
  const out = document.createElement('canvas');
  out.width = cols * W; out.height = names.length * H;
  const g = out.getContext('2d');
  names.forEach((name, row) => {
    const a = ACTIONS[name];
    let i = 0;
    play(hero, weapon, name, (t, m) => {
      if (i >= a.shots.length || t < a.shots[i] - DT / 2) return;
      g.drawImage(shoot(m, view || a.cam || 'cote', zoom), i * W, row * H);
      g.fillStyle = '#ffe66b'; g.font = '700 15px Arial';
      g.fillText((i ? '' : CREW[hero][0] + ' ' + name + '  ') + Math.round(t * 1000) + ' ms', i * W + 8, row * H + 20);
      i++;
    });
  });
  return out.toDataURL('image/jpeg', .86);
}

/* ------------------------------------------------------------ mesures */

const UPRIGHT = V(0, 1, -.28).normalize(), ALONG = V(0, 0, 1);
const GRIP = [V(0, -.125, .03), .036, UPRIGHT], GRIP_LEFT = [V(-.86, -.125, .03), .036, UPRIGHT];
const FRONT_AT = {1: [V(0, -.02, -.27), .075, ALONG], 2: [V(0, -.055, -.19), .05, ALONG], 5: [V(0, -.125, -.25), .045, V(0, 1, -.1).normalize()],
  6: [V(0, .02, -.24), .08, ALONG], 8: [V(0, .02, -.27), .08, ALONG], 10: [V(0, -.01, -.24), .07, ALONG]};
const ARM_R = f => .41 * (.314 * (1 - f) ** .84 + .014); // rayon sculpté du bras à la fraction f
/** Pire écart, sur les deux derniers os, entre la surface du bras et celle de la poignée (jour ou pénétration), en mètres. */
function gap(m, chain, [at, r, dir]) {
  const w = m.weaponByType[m.weaponIndex], node = chain === m.avatar.rear ? w.userData.gripRear : w.userData.gripFront;
  if (node) { const k = relativeMatrix(node, w, new T.Matrix4()); at = V().setFromMatrixPosition(k); dir = V(0, 1, 0).transformDirection(k); r = node.userData.rayon ?? r; }
  const c = V().copy(at).applyMatrix4(w.matrixWorld), axis = V().copy(dir).transformDirection(w.matrixWorld);
  const j3 = chain.bones[3].getWorldPosition(V()), j4 = chain.bones[4].getWorldPosition(V());
  const tip = chain.bones[4].localToWorld(V(0, chain.tip, 0));
  let worst = 0;
  for (const [p, f] of [[j3, .6], [j3.clone().lerp(j4, .5), .7], [j4, .8], [j4.clone().lerp(tip, .5), .9], [tip, 1]]) {
    p.sub(c); p.addScaledVector(axis, -p.dot(axis));
    worst = Math.max(worst, Math.abs(p.length() - r * 1.1 - ARM_R(f)));
  }
  return worst;
}
function measure(hero, weapon, names) {
  const res = {};
  for (const name of names) {
    let rear = 0, front = 0, slip = 0, steps = 0, stretch = 0, jump = 0, low = 9, nan = false;
    const at = new Map(), last = new Map();
    play(hero, weapon, name, (t, m, state) => {
      const av = m.avatar;
      rear = Math.max(rear, gap(m, av.rear, GRIP));
      front = Math.max(front, gap(m, av.front, weapon === 0 ? GRIP_LEFT : FRONT_AT[weapon]));
      for (const c of av.legs) {
        const p = c.bones[3].getWorldPosition(V());
        nan ||= !Number.isFinite(p.x + p.y + p.z);
        low = Math.min(low, p.y);
        const rel = p.clone().sub(m.root.position);
        if (last.has(c)) jump = Math.max(jump, rel.distanceTo(last.get(c)));
        last.set(c, rel);
        stretch = Math.max(stretch, c.bones[1].position.length() / c.rest[1].length());
        if (!c.planted || t < 0) { at.delete(c); continue; }
        if (!at.has(c)) { at.set(c, p); steps++; } else slip = Math.max(slip, Math.hypot(p.x - at.get(c).x, p.z - at.get(c).z));
      }
    });
    const cm = v => +(v * 100).toFixed(1);
    res[name] = {arriere: cm(rear), avant: cm(front), glisse: cm(slip), appuis: steps, etire: +stretch.toFixed(2), saccade: cm(jump), sol: cm(low), nan};
  }
  return res;
}

/** Coût moyen d'une mise à jour (µs) et mémoire allouée par image (octets). */
function cost(n = 4000) {
  const m = actor(0, 5), pos = V(0, Y, 0), look = V(0, 0, -1), st = {grounded: true, speed: 7.8, charge: 0};
  m.revive();
  for (let i = 0; i < 1500; i++) { pos.z -= .1; m.update(DT, pos, UP, look, st); }
  window.gc?.();
  const mem = performance.memory?.usedJSHeapSize || 0, t0 = performance.now();
  for (let i = 0; i < n; i++) { pos.z -= .1; m.update(DT, pos, UP, look, st); if (i % 40 === 0) m.fire(5); }
  return {us: +((performance.now() - t0) * 1000 / n).toFixed(1), octets: Math.round(((performance.memory?.usedJSHeapSize || 0) - mem) / n)};
}
function budget(hero, weapon) {
  play(hero, weapon, 'repos', () => {});
  const m = actor(hero, weapon);
  const others = [grid, floor]; others.forEach(o => { o.visible = false; });
  const read = d => { m.avatar.setDistance(d); shoot(m, 'trois'); return [renderer.info.render.calls, renderer.info.render.triangles]; };
  const r = {pres: read(5), loin: read(30)};
  others.forEach(o => { o.visible = true; });
  return r;
}
function muzzle(weapon) {
  play(1, weapon, 'repos', () => {});
  const m = actor(1, weapon);
  return [m.muzzleWorld(V(), 0).toArray().map(v => +v.toFixed(3)), m.muzzleWorld(V(), 1).toArray().map(v => +v.toFixed(3))];
}
window.banc = {ACTIONS: Object.keys(ACTIONS), strips, measure, cost, budget, muzzle};

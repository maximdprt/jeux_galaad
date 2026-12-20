// Banc d'essai du modèle de poulpe (3e personne).
// ?state=idle|idle0|idle1|idle2|idle5|idle6|fire6|walk|walk0|roll|flick|charge50|charge100|swim|swimmove|dive|pop|air|dead|colors|bomb
// Options : &cam=back|front|side|top  &focus=0..3  &live=1 (boucle temps réel)  &dist=4.2
// Poulpes : 0 Gicleur (orange), 1 Rouleau (bleu), 2 Harpon-charge (orange), 3 nageur (bleu).
import * as THREE from 'three';
import { OctopusModel } from '../src/game/octopusModel.js';
import { makeBomb, WEAPON_MESH_BUILDERS } from '../src/game/weaponMeshes.js';
import { Planet } from '../src/world/planet.js';
import { Environment } from '../src/world/environment.js';
import { GLOBAL_UNIFORMS } from '../src/render/shaderMods.js';

const q = new URLSearchParams(location.search);
const stateName = q.get('state') || 'idle';
const live = q.get('live') === '1';
const camMode = q.get('cam') || 'back';
const TEAM = ['#ff6a1f', '#3a6bff'];
const COLLIDER_R = 0.55;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 600);
const env = new Environment(scene, renderer);

// ---- sol : une vraie Planet du jeu, rayon 8
const planet = new Planet({ pos: [0, -8, 0], r: 8, theme: 'sand', boulders: 0, decor: false }, 0, 3);
scene.add(planet.build([]));

// ---- acteurs
const H = 1 / 60;
const actors = [];
function addActor(i, color, weaponType, name, x) {
  const dir = new THREE.Vector3(x, 8, 0.6).normalize();
  const heading = new THREE.Vector3(0, 0, -1);
  heading.addScaledVector(dir, -heading.dot(dir)).normalize();
  const model = new OctopusModel(color, name, weaponType);
  scene.add(model.root);
  const a = {
    i, model, dir, heading, speed: 0, air: 0, pitch: 0,
    st: { grounded: true, swimming: false, rolling: false, charge: 0 },
    pos: new THREE.Vector3(), look: new THREE.Vector3(),
  };
  actors.push(a);
  return a;
}
addActor(0, TEAM[0], 0, 'Gicleur', -2.7);
addActor(1, TEAM[1], 1, 'Rouleau', -0.9);
addActor(2, TEAM[0], 2, 'Harpon', 0.9);
addActor(3, TEAM[1], 0, 'Nageur', 2.7);
actors[3].st.swimming = true;

// ---- de l'encre bleue sous le nageur (couleurs de sommet de la planète) pour juger la lisibilité de la flaque
{
  const geo = planet.mesh.geometry;
  const pos = geo.attributes.position, col = geo.attributes.color;
  const c = new THREE.Color(TEAM[1]).multiplyScalar(0.8);
  const v = new THREE.Vector3();
  const lane = actors[3].dir.x * 8;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.y > 2 && Math.abs(v.x - lane) < 1.35) col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

const _axis = new THREE.Vector3();
const _right = new THREE.Vector3();
let time = 0, updAcc = 0, updN = 0;

function place(a) {
  a.pos.copy(a.dir).multiplyScalar(planet.surfaceRadius(a.dir) + COLLIDER_R + a.air).add(planet.center);
  a.look.copy(a.heading).multiplyScalar(Math.cos(a.pitch)).addScaledVector(a.dir, Math.sin(a.pitch));
}
function stepActor(a, h) {
  if (a.speed > 0) {
    _axis.crossVectors(a.dir, a.heading).normalize();
    const ang = (a.speed * h) / (planet.r + COLLIDER_R);
    a.dir.applyAxisAngle(_axis, ang).normalize();
    a.heading.applyAxisAngle(_axis, ang);
    a.heading.addScaledVector(a.dir, -a.heading.dot(a.dir)).normalize();
  }
  place(a);
  const grounded = a.air <= 0 && a.st.grounded;
  const t0 = performance.now();
  a.model.update(h, a.pos, a.dir, a.look, {
    grounded, speed: a.speed, ground: grounded ? planet : null,
    swimming: a.st.swimming, rolling: a.st.rolling, charge: a.st.charge,
  });
  updAcc += performance.now() - t0;
  updN++;
}
function step(seconds, h = H) {
  const n = Math.max(0, Math.round(seconds / h));
  for (let k = 0; k < n; k++) {
    time += h;
    for (const a of actors) stepActor(a, h);
  }
}

let focus = q.has('focus') ? +q.get('focus') : -1;
let dist = q.has('dist') ? +q.get('dist') : 0;
const _f = new THREE.Vector3(), _u = new THREE.Vector3(), _h = new THREE.Vector3();
function placeCamera() {
  let d = dist;
  if (focus >= 0) {
    const a = actors[focus];
    _f.copy(a.pos); _u.copy(a.dir); _h.copy(a.heading);
    d = d || 2.9;
  } else {
    _f.set(0, 0, 0);
    for (const a of actors) _f.add(a.pos);
    _f.multiplyScalar(1 / actors.length);
    _u.copy(_f).sub(planet.center).normalize();
    _h.copy(actors[1].heading);
    d = d || 6.6;
  }
  _right.crossVectors(_h, _u).normalize();
  camera.up.copy(_u);
  if (camMode === 'front') {
    camera.position.copy(_f).addScaledVector(_h, d * 0.9).addScaledVector(_u, d * 0.22).addScaledVector(_right, d * 0.12);
    camera.lookAt(_f.clone().addScaledVector(_u, 0.05));
  } else if (camMode === 'side') {
    camera.position.copy(_f).addScaledVector(_right, d * 0.95).addScaledVector(_u, d * 0.18).addScaledVector(_h, d * 0.15);
    camera.lookAt(_f.clone().addScaledVector(_u, 0.05));
  } else if (camMode === 'top') {
    camera.position.copy(_f).addScaledVector(_u, d).addScaledVector(_h, -d * 0.25);
    camera.lookAt(_f);
  } else {
    // 3e personne, derrière l'épaule droite
    camera.position.copy(_f).addScaledVector(_h, -d).addScaledVector(_u, d * 0.38).addScaledVector(_right, focus >= 0 ? d * 0.2 : 0);
    camera.lookAt(_f.clone().addScaledVector(_h, 1.6).addScaledVector(_u, 0.25));
  }
  camera.updateMatrixWorld();
}
function render() {
  placeCamera();
  GLOBAL_UNIFORMS.uTime.value = time;
  env.update(camera, _f, 'high');
  renderer.render(scene, camera);
}

const A = actors;
const STATES = {
  idle() { step(1.6); },
  idle0() { focus = 0; step(1.6); },
  idle1() { focus = 1; step(1.6); },
  idle2() { focus = 2; step(1.6); },
  walk() { for (const a of A) a.speed = a.st.swimming ? 13 : 7; step(1.3); },
  walk0() { focus = 0; A[0].speed = 9; step(1.3); },
  roll() { focus = 1; A[1].st.rolling = true; A[1].speed = 8; step(1.2); },
  flick() { focus = 1; step(1.0); A[1].model.fire(); step(0.1); },
  charge50() { focus = 2; A[2].pitch = 0.12; step(0.8); A[2].st.charge = 0.5; step(0.5); },
  charge100() { focus = 2; A[2].pitch = 0.12; step(0.8); A[2].st.charge = 1; step(0.5); },
  shot() { focus = 2; step(0.8); A[2].st.charge = 1; step(0.5); A[2].st.charge = 0; A[2].model.fire(); step(0.03); },
  swim() { focus = 3; step(1.6); },
  swimmove() { focus = 3; A[3].speed = 14; step(1.3); },
  dive() { focus = 3; A[3].st.swimming = false; A[3].speed = 8; step(1.2); A[3].st.swimming = true; A[3].speed = 14; step(0.06); },
  pop() { focus = 3; A[3].speed = 14; step(1.2); A[3].st.swimming = false; A[3].speed = 8; step(0.07); },
  pop2() { focus = 3; A[3].speed = 14; step(1.2); A[3].st.swimming = false; A[3].speed = 8; step(0.16); },
  pop3() { focus = 3; A[3].speed = 14; step(1.2); A[3].st.swimming = false; A[3].speed = 8; step(0.6); },
  air() { focus = 0; step(0.8); A[0].model.jump(); for (let k = 0; k < 14; k++) { A[0].air = Math.min(1.4, A[0].air + 0.12); A[0].speed = 6; step(H); } },
  hit() { focus = 0; step(0.8); A[0].model.hit(); A[0].model.setHealth(0.4); step(0.03); },
  dead() { focus = 0; step(0.8); A[0].model.die(); step(0.12); },
  dead2() { focus = 0; step(0.8); A[0].model.die(); step(0.5); A[0].model.revive(); step(0.4); },
  idle5() { focus = 0; A[0].model.setWeaponType(5); step(1.6); },
  idle6() { focus = 0; A[0].model.setWeaponType(6); step(1.6); },
  fire6() { focus = 0; A[0].model.setWeaponType(6); step(1.2); A[0].model.fire(); step(0.03); },
  colors() { step(1.0); A.forEach((a, i) => a.model.setColor(TEAM[(i + 1) % 2])); A[0].model.setWeaponType(2); A[2].model.setWeaponType(0); step(0.6); },
  bomb() {
    focus = 0; dist = dist || 2.4; step(1.0);
    TEAM.forEach((c, k) => {
      const b = makeBomb(c);
      b.position.copy(A[0].pos).addScaledVector(A[0].dir, 0.5 + k * 0.1).addScaledVector(A[0].heading, -0.2).addScaledVector(_right.crossVectors(A[0].heading, A[0].dir), 0.9 + k * 0.55);
      b.quaternion.copy(A[0].model.body.quaternion);
      b.rotateZ(k * 0.5);
      b.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
      scene.add(b);
    });
  },
};

function applyState(name) {
  for (const a of actors) place(a);
  (STATES[name] || STATES.idle)();
  render();
}

/** Coût moyen de update() par poulpe, en ms : { mixed, walking } (scénario mêlé, et pire cas « tout le monde marche »). */
function bench(frames = 2400) {
  const run = (scenario) => {
    for (const a of A) { a.air = 0; a.st.grounded = true; }
    const t0 = performance.now();
    let n = 0;
    for (let i = 0; i < frames; i++) {
      time += H;
      scenario(i);
      for (const a of A) {
        if (a.speed > 0) {
          _axis.crossVectors(a.dir, a.heading).normalize();
          a.dir.applyAxisAngle(_axis, (a.speed * H) / 8.55).normalize();
          a.heading.addScaledVector(a.dir, -a.heading.dot(a.dir)).normalize();
        }
        place(a);
      }
      const t1 = performance.now();
      for (const a of A) {
        a.model.update(H, a.pos, a.dir, a.look, {
          grounded: a.air <= 0, speed: a.speed, ground: a.air <= 0 ? planet : null,
          swimming: a.st.swimming, rolling: a.st.rolling, charge: a.st.charge,
        });
        n++;
      }
      acc += performance.now() - t1;
    }
    void t0;
    return n;
  };
  let acc = 0;
  // échauffement JIT
  run((i) => { A.forEach((a) => { a.speed = 7; a.st.swimming = false; }); void i; });
  acc = 0;
  let n = run((i) => {
    A[0].speed = 8; A[0].st.swimming = false; if (i % 9 === 0) A[0].model.fire();
    if (i % 400 === 0) A[0].model.setWeaponType([0, 5, 6][(i / 400) % 3]);
    A[1].speed = 8; A[1].st.rolling = (i % 240) < 160; if (i % 240 === 200) A[1].model.fire();
    A[2].speed = (i % 300) < 150 ? 0 : 6; A[2].st.charge = ((i % 120) / 90);
    A[3].speed = 14; A[3].st.swimming = (i % 200) < 130;
    if (i % 180 === 0) A[0].model.land(8);
    if (i % 350 === 0) A[2].model.hit();
  });
  const mixed = acc / n;
  acc = 0;
  n = run(() => { A.forEach((a) => { a.speed = 8; a.st.swimming = false; a.st.rolling = false; a.st.charge = 0; }); });
  const walking = acc / n;
  return { mixed, walking };
}

document.getElementById('tag').textContent = live ? 'live — 1/2/3 : arme · S : nage · R : roule · C : charge · F : tir · K : mort · flèche haut : avancer' : `state=${stateName} cam=${camMode}`;

window.__MODEL__ = {
  actors, planet, scene, camera, renderer, step, render, applyState, bench,
  states: Object.keys(STATES), builders: WEAPON_MESH_BUILDERS,
  meanUpdateMs: () => (updN ? updAcc / updN : 0),
  ready: false,
};

if (live) {
  focus = focus < 0 ? 1 : focus;
  for (const a of actors) place(a);
  const me = () => actors[focus];
  addEventListener('keydown', (e) => {
    const a = me();
    if ('12356'.includes(e.key)) a.model.setWeaponType(+e.key === 3 ? 2 : +e.key === 1 ? 0 : +e.key === 2 ? 1 : +e.key);
    if (e.key === 's') a.st.swimming = !a.st.swimming;
    if (e.key === 'r') a.st.rolling = !a.st.rolling;
    if (e.key === 'c') a.st.charge = a.st.charge > 0 ? 0 : 1;
    if (e.key === 'f') a.model.fire();
    if (e.key === 'h') a.model.hit();
    if (e.key === 'k') { if (a.model.deathT >= 0) a.model.revive(); else a.model.die(); }
    if (e.key === 'ArrowUp') a.speed = a.st.swimming ? 14 : 8;
    if (e.key === 'Tab') { focus = (focus + 1) % actors.length; e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { if (e.key === 'ArrowUp') me().speed = 0; });
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    for (const a of actors) stepActor(a, dt);
    render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else {
  applyState(stateName);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (!live) render();
});
window.__MODEL__.ready = true;

// Banc d'essai du viewmodel : ?state=idle0|idle1|idle2|run|fire0|fire1|fire2|reload|reload2|switch|grapple|shoot|retract|dead|land|sway|lowammo|ink
// Options : &live=1 (boucle temps réel, clic = tir, R = recharger, 1/2/3 = arme, G = grappin), &color=%2337d0ff, &env=0
import * as THREE from 'three';
import { Viewmodel } from '../src/game/viewmodel.js';

const q = new URLSearchParams(location.search);
const stateName = q.get('state') || 'idle0';
const live = q.get('live') === '1';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.autoClear = false;
renderer.setClearColor(0x000000, 0); // fond bleu nuit uni : celui de la page (CSS)
document.body.appendChild(renderer.domElement);

const vm = new Viewmodel();
vm.setAspect(innerWidth / innerHeight);
if (q.get('color')) vm.setColor(q.get('color'));

// IBL du monde (le vrai ciel du jeu) pour juger les reflets mouillés
if (q.get('env') !== '0') {
  try {
    const { Environment } = await import('../src/world/environment.js');
    const worldScene = new THREE.Scene();
    new Environment(worldScene, renderer);
    vm.setEnvironment(worldScene.environment);
  } catch (e) {
    console.warn('IBL indisponible : ' + e.message);
  }
}

const H = 1 / 60;
const st = { lookDX: 0, lookDY: 0, speed: 0, grounded: true, landed: 0, time: 0, dead: false, ammoFrac: 1, inkFrac: 0.5 };
let updAcc = 0, updN = 0;

function step(seconds, h = H) {
  const n = Math.max(0, Math.round(seconds / h));
  for (let i = 0; i < n; i++) {
    st.time += h;
    const t0 = performance.now();
    vm.update(h, st);
    updAcc += performance.now() - t0;
    updN++;
    st.landed = 0;
  }
}
function render() {
  renderer.clear();
  renderer.clearDepth();
  renderer.render(vm.scene, vm.camera);
}

const STATES = {
  idle0() { step(1.0); },
  idle1() { vm.setWeapon(1); step(1.0); },
  idle2() { vm.setWeapon(2); step(1.0); },
  run() { st.speed = 1; step(1.0); for (let i = 0; i < 40 && Math.abs(Math.sin(vm.bobPhase)) < 0.97; i++) step(H); },
  fire0() { step(0.6); vm.fire(0); step(H); },
  fire1() { vm.setWeapon(1); step(0.8); vm.fire(1); step(H); },
  fire2() { vm.setWeapon(2); step(0.8); vm.fire(2); step(H); },
  bolt() { vm.setWeapon(2); step(0.8); vm.fire(2); step(0.3); },
  reload() { st.ammoFrac = 0.1; step(0.6); vm.reload(1.4); step(0.7); },
  reload1() { vm.setWeapon(1); st.ammoFrac = 0; step(0.8); vm.reload(1.6); step(0.8); },
  reload2() { vm.setWeapon(2); st.ammoFrac = 0; step(0.8); vm.fire(2); vm.reload(1.5); step(0.75); },
  switch() { step(0.6); vm.setWeapon(1); step(0.1); },
  switch2() { step(0.6); vm.setWeapon(1); step(0.25); },
  shoot() { step(0.6); vm.setGrapple('shoot'); step(0.05); },
  grapple() { step(0.6); vm.setGrapple('shoot'); step(0.15); vm.setGrapple('attached'); step(0.5); },
  retract() { step(0.6); vm.setGrapple('shoot'); step(0.15); vm.setGrapple('attached'); step(0.4); vm.setGrapple('retract'); step(0.12); },
  dead() { step(0.6); st.dead = true; step(0.07); },
  dead2() { st.dead = true; step(1.0); },
  land() { step(0.6); st.landed = 12; step(0.07); },
  sway() { step(0.6); for (let i = 0; i < 10; i++) { st.lookDX = 40; st.lookDY = -15; step(H); } st.lookDX = st.lookDY = 0; },
  lowammo() { st.ammoFrac = 0.15; step(1.0); },
  ink() { st.inkFrac = 1; step(1.5); },
};

function applyState(name) {
  (STATES[name] || STATES.idle0)();
  render();
}

/** Coût moyen de update() en ms sur un scénario agité (course, souris, tirs, rechargement, grappin). */
function bench(frames = 3000) {
  const s = { lookDX: 0, lookDY: 0, speed: 1, grounded: true, landed: 0, time: 0, dead: false, ammoFrac: 1, inkFrac: 1 };
  for (let i = 0; i < 200; i++) vm.update(H, s); // échauffement JIT
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    s.time += H;
    s.lookDX = Math.sin(i * 0.13) * 30;
    s.lookDY = Math.cos(i * 0.09) * 12;
    s.landed = i % 240 === 0 ? 10 : 0;
    s.ammoFrac = 1 - (i % 320) / 320;
    if (i % 6 === 0) vm.fire(vm.shown);
    if (i % 400 === 399) vm.reload(1.2);
    if (i % 500 === 250) vm.setWeapon((vm.weaponIndex + 1) % 3);
    if (i % 300 === 100) vm.setGrapple('shoot');
    if (i % 300 === 110) vm.setGrapple('attached');
    if (i % 300 === 200) vm.setGrapple('retract');
    if (i % 300 === 230) vm.setGrapple('idle');
    vm.update(H, s);
  }
  return (performance.now() - t0) / frames;
}

document.getElementById('tag').textContent = live ? 'live — clic : tir · R : recharger · 1/2/3 : arme · G : grappin · K : mort' : 'state=' + stateName;

window.__VM__ = {
  vm, st, renderer, step, render, applyState, bench, states: Object.keys(STATES),
  meanUpdateMs: () => (updN ? updAcc / updN : 0),
  ready: false,
};

if (live) {
  let last = performance.now(), mx = 0, my = 0, gr = false;
  addEventListener('mousemove', (e) => { mx += e.movementX; my += e.movementY; });
  addEventListener('mousedown', () => vm.fire(vm.shown));
  addEventListener('keydown', (e) => {
    if (e.key === 'r') vm.reload(1.3);
    if ('123'.includes(e.key)) vm.setWeapon(+e.key - 1);
    if (e.key === 'g') { gr = !gr; vm.setGrapple(gr ? 'shoot' : 'retract'); if (gr) setTimeout(() => gr && vm.setGrapple('attached'), 120); else setTimeout(() => !gr && vm.setGrapple('idle'), 400); }
    if (e.key === 'k') st.dead = !st.dead;
    if (e.key === 'w') st.speed = 1;
    if (e.key === ' ') st.landed = 12;
  });
  addEventListener('keyup', (e) => { if (e.key === 'w') st.speed = 0; });
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    st.lookDX = mx; st.lookDY = my; mx = my = 0;
    st.time += dt;
    vm.update(dt, st);
    st.landed = 0;
    render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} else {
  applyState(stateName);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  vm.setAspect(innerWidth / innerHeight);
  if (!live) render();
});
window.__VM__.ready = true;

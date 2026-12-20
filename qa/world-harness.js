// Standalone check of the world: environment, arena, octopus models, ropes, projectiles, post.
import * as THREE from 'three';
import { Environment } from '../src/world/environment.js';
import { Arena } from '../src/world/arena.js';
import { MAPS } from '../src/world/maps.js';
import { FX } from '../src/fx/particles.js';
import { OctopusModel } from '../src/game/octopusModel.js';
import { Rope } from '../src/game/rope.js';
import { Body } from '../src/game/body.js';
import { Projectiles, WEAPONS } from '../src/game/weapons.js';
import { Post } from '../src/render/post.js';
import { GLOBAL_UNIFORMS } from '../src/render/shaderMods.js';
import { makeTangent } from '../src/util/math.js';

const params = new URLSearchParams(location.search);
const mapIndex = parseInt(params.get('map') || '0', 10);
const shot = params.get('shot') || 'overview';
const errors = [];
addEventListener('error', (e) => errors.push(e.message));

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(80, innerWidth / innerHeight, 0.05, 1200);
const env = new Environment(scene, renderer);
const t0 = performance.now();
const arena = new Arena(scene, MAPS[mapIndex]);
const buildMs = performance.now() - t0;
env.setPreset(MAPS[mapIndex].sky);
const fx = new FX(scene);
const post = new Post(renderer, scene, camera, null, null);
const game = {
  arena, combatants: [], time: 0, fx, audio: null,
  onProjectileHit() {}, onExplosion() {},
};
const projectiles = new Projectiles(scene, fx, game);

// three octopuses walking on planet 0
const colors = ['#ff6b55', '#3fd0ff', '#b48cff'];
const pl = arena.planets[0];
const octos = colors.map((c, i) => {
  const m = new OctopusModel(c, ['Octave', 'Sépia', 'Bulle'][i]);
  scene.add(m.root);
  const b = new Body();
  const dir = new THREE.Vector3(Math.sin(i * 0.5) * 0.3, 1, Math.cos(i * 0.5) * 0.3 + i * 0.15).normalize();
  b.placeAt(pl.surfacePoint(dir, new THREE.Vector3(), 0.6), dir);
  m.setWeapon(i % 3);
  return { m, b, look: new THREE.Vector3(1, 0, 0), fwd: new THREE.Vector3(1, 0, 0) };
});
const rope = new Rope(scene, '#3fd0ff');

let simT = 0;
function sim(dt) {
  simT += dt;
  game.time = simT;
  arena.update(simT, dt);
  octos.forEach((o, i) => {
    const up = o.b.up;
    o.fwd.applyAxisAngle(up, dt * (0.4 + i * 0.2));
    makeTangent(o.fwd, up);
    o.look.copy(o.fwd);
    const eye = o.b.pos.clone().addScaledVector(up, 0.42);
    o.b.step({ moveX: 0, moveY: i === 2 ? 0 : 1, fwd: o.fwd, look: o.look, eye, jumpPressed: i === 1 && Math.floor(simT * 0.7) !== Math.floor((simT - dt) * 0.7), jumpHeld: true, inkPressed: false, grapplePressed: false, grappleHeld: false }, arena, dt);
    o.b.events.length = 0;
  });
  projectiles.update(dt);
  fx.update(dt);
}

function shoot() {
  const o = octos[0];
  const eye = o.b.pos.clone().addScaledVector(o.b.up, 0.5);
  for (let w = 0; w < 3; w++) {
    const v = o.look.clone().addScaledVector(o.b.up, 0.25 + w * 0.1).normalize().multiplyScalar(WEAPONS[w].speed);
    projectiles.spawn({ owner: 'x', weapon: w, pos: eye.clone(), vel: v, color: colors[w] });
  }
}

function frame(dt) {
  GLOBAL_UNIFORMS.uTime.value = simT;
  octos.forEach((o) => o.m.update(dt, o.b.pos, o.b.up, o.look, { grounded: o.b.grounded, speed: o.b.speed, ground: o.b.groundPlanet }));
  const a = octos[0];
  if (shot === 'overview') {
    const R = arena.boundsRadius - 15;
    camera.position.set(R * 0.7, R * 0.35, R * 0.75);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
  } else if (shot === 'octo') {
    const up = a.b.up;
    camera.up.copy(up);
    camera.position.copy(a.b.pos).addScaledVector(up, 1.2).addScaledVector(a.fwd, 3.2).addScaledVector(new THREE.Vector3().crossVectors(a.fwd, up), 1.5);
    camera.lookAt(a.b.pos.clone().addScaledVector(up, 0.2));
  } else {
    // fps: eye of octopus 2 looking along the surface
    const o = octos[2];
    camera.up.copy(o.b.up);
    camera.position.copy(o.b.pos).addScaledVector(o.b.up, 0.42);
    camera.lookAt(camera.position.clone().add(o.fwd).addScaledVector(o.b.up, 0.05));
  }
  const gp = arena.anchors[0]?.pos || new THREE.Vector3(0, 20, 0);
  rope.update(dt, octos[1].b.pos, gp, 'attached', octos[1].b.up);
  env.update(camera, a.b.pos, 'high');
  fx.setScale(renderer.domElement.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
  post.render(dt);
}

window.__W__ = {
  advance(seconds, withShots = false) {
    const n = Math.round(seconds * 120);
    for (let i = 0; i < n; i++) {
      sim(1 / 120);
      if (withShots && i % 60 === 0) shoot();
    }
    frame(1 / 60);
    return { errors, buildMs, grounded: octos.map((o) => o.b.grounded), pos: octos.map((o) => o.b.pos.toArray()), proj: projectiles.list.length };
  },
  timeRender(n = 30) {
    const t = performance.now();
    for (let i = 0; i < n; i++) { sim(1 / 60); frame(1 / 60); }
    return (performance.now() - t) / n;
  },
  errors,
  buildMs,
};
window.__READY__ = true;

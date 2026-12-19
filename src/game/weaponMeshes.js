import * as THREE from 'three';

/* Procedural ink blasters. Each points along -Z, grip at the origin, muzzle in userData. */

const SHELL = new THREE.MeshPhysicalMaterial({ color: 0x1f2d55, roughness: 0.35, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const BRASS = new THREE.MeshStandardMaterial({ color: 0xffc96b, roughness: 0.3, metalness: 0.85 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x0c1226, roughness: 0.6, metalness: 0.2 });

function inkMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.55,
    roughness: 0.15,
    transmission: 0,
    clearcoat: 1,
  });
}
function glassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xd8f6ff,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.35,
    clearcoat: 1,
    depthWrite: false,
  });
}

function cyl(rt, rb, h, seg, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.rotation.x = Math.PI / 2; // along Z
  return m;
}

export function makeSquirter(inkColor) {
  const g = new THREE.Group();
  const body = cyl(0.075, 0.09, 0.5, 16, SHELL);
  body.position.z = -0.18;
  g.add(body);
  const nozzle = cyl(0.03, 0.06, 0.18, 12, BRASS);
  nozzle.position.z = -0.5;
  g.add(nozzle);
  const tip = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 16), BRASS);
  tip.position.z = -0.59;
  g.add(tip);
  // glass ink tank on top
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), glassMaterial());
  tank.position.set(0, 0.13, -0.08);
  g.add(tank);
  const ink = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), inkMaterial(inkColor));
  ink.position.copy(tank.position);
  ink.position.y -= 0.015;
  g.add(ink);
  const neck = cyl(0.025, 0.025, 0.06, 8, BRASS);
  neck.rotation.x = 0;
  neck.position.set(0, 0.06, -0.08);
  g.add(neck);
  // grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.08), DARK);
  grip.position.set(0, -0.1, 0.02);
  grip.rotation.x = 0.25;
  g.add(grip);
  // fins
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.16), inkMaterial(inkColor));
    fin.position.set(s * 0.085, 0.02, -0.25);
    g.add(fin);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.62);
  g.add(muzzle);
  g.userData = { muzzle, ink };
  return g;
}

export function makeBomber(inkColor) {
  const g = new THREE.Group();
  const barrel = cyl(0.13, 0.12, 0.46, 20, SHELL);
  barrel.position.z = -0.24;
  g.add(barrel);
  for (const z of [-0.05, -0.25, -0.45]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 24), BRASS);
    band.position.z = z;
    g.add(band);
  }
  const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 20), DARK);
  mouth.rotation.x = Math.PI / 2;
  mouth.position.z = -0.48;
  g.add(mouth);
  const bomb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), inkMaterial(inkColor));
  bomb.position.z = -0.44;
  g.add(bomb);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.09), DARK);
  grip.position.set(0, -0.16, 0.0);
  grip.rotation.x = 0.25;
  g.add(grip);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 6), SHELL);
  drum.position.set(0, -0.1, -0.2);
  g.add(drum);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.52);
  g.add(muzzle);
  g.userData = { muzzle, ink: bomb };
  return g;
}

export function makeHarpoon(inkColor) {
  const g = new THREE.Group();
  const barrel = cyl(0.04, 0.05, 0.85, 12, SHELL);
  barrel.position.z = -0.38;
  g.add(barrel);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, 0.8), BRASS);
  rail.position.set(0, 0.055, -0.38);
  g.add(rail);
  // harpoon bolt
  const shaft = cyl(0.012, 0.012, 0.7, 6, BRASS);
  shaft.position.set(0, 0.085, -0.45);
  g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 8), inkMaterial(inkColor));
  head.rotation.x = -Math.PI / 2;
  head.position.set(0, 0.085, -0.86);
  g.add(head);
  // spring coils
  for (let i = 0; i < 5; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.008, 6, 16), BRASS);
    coil.position.z = -0.05 - i * 0.035;
    g.add(coil);
  }
  // crystal scope
  const scope = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), inkMaterial(inkColor));
  scope.position.set(0, 0.12, -0.1);
  scope.scale.set(0.8, 0.8, 1.6);
  g.add(scope);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.22), DARK);
  stock.position.set(0, -0.03, 0.12);
  g.add(stock);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.07), DARK);
  grip.position.set(0, -0.12, -0.02);
  grip.rotation.x = 0.25;
  g.add(grip);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.04, -0.85);
  g.add(muzzle);
  g.userData = { muzzle, ink: head, bolt: [shaft, head] };
  return g;
}

export const WEAPON_MESH_BUILDERS = [makeSquirter, makeBomber, makeHarpoon];

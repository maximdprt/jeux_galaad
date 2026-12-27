import { relic } from './relics.js';
import { makeArsenalWeapon, hasArsenal } from './arsenal.js';
import { URLP } from '../config.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { softDotTexture } from '../util/textures.js';

/*
 * Armes d'encre procédurales. Chaque arme pointe vers -Z, poignée à l'origine.
 * userData commun :
 *   muzzle   Object3D au bout du canon
 *   ink      petit réservoir d'encre (Mesh)
 *   inkMats  matériaux teintés à la couleur d'équipe (voir setWeaponInk)
 *   grips    [{ pos, axis }] points de prise (repère de l'arme) pour les tentacules
 * Rouleau : userData.drum (Group, tourne autour de X).
 * Harpon-charge : userData.chargeInk (Mesh, scale.y = charge), userData.glow (Group au bout du canon).
 */

const SHELL = new THREE.MeshPhysicalMaterial({ color: 0x1f2d55, roughness: 0.35, metalness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const BRASS = new THREE.MeshStandardMaterial({ color: 0xffc96b, roughness: 0.3, metalness: 0.85 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x0c1226, roughness: 0.6, metalness: 0.2 });
const CREAM = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.55, metalness: 0.05 });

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
function grip(x, y, z, ax, ay, az) {
  return { pos: new THREE.Vector3(x, y, z), axis: new THREE.Vector3(ax, ay, az).normalize() };
}

/** Re-tint a weapon (or bomb) built by this module. */
export function setWeaponInk(group, color) {
  const ud = group.userData;
  if (!ud || !ud.inkMats) return;
  for (const m of ud.inkMats) {
    m.color.set(color);
    if (m.emissive) m.emissive.set(color);
  }
  if (ud.glowMats) for (const m of ud.glowMats) m.color.set(color).lerp(_white, 0.35);
}
const _white = new THREE.Color(0xffffff);

// Extra close-up parts only rendered for the player holding the weapon.
export function fitInstruments(g,type) {
  const ink=g.userData.inkMats[0];
  const part=(parent,geometry,mat,x,y,z)=>{
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  };
  const hoop=(parent,r,width,material,x,y,z)=>
    part(parent,new THREE.TorusGeometry(r,width,10,40),material,x,y,z);
  const tube=(points,r,material)=>{
    const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    return part(g,new THREE.TubeGeometry(path,24,r,8),material,0,0,0);
  };
  const dial=new THREE.Group();
  dial.position.set(type===6?-.12:-.097,type===1?.035:.051,type===1?.105:.071);
  part(g,new THREE.BoxGeometry(.115,.048,.045),BRASS,-.05,.03,.046);
  dial.rotation.set(-.26,-.44,0);
  g.add(dial);
  part(dial,new THREE.CylinderGeometry(.065,.061,.044,40),SHELL,0,0,-.015).rotation.x=Math.PI/2;
  part(dial,new THREE.CircleGeometry(.057,40),DARK,0,0,.009);
  hoop(dial,.058,.007,BRASS,0,0,.008);
  hoop(dial,.049,.002,CREAM,0,0,.01);
  for(let i=0;i<13;i++){
    const a=-2.23+i*4.46/12;
    part(dial,new THREE.BoxGeometry(.004,i%3?.006:.012,.003),i<3?ink:CREAM,
      Math.sin(a)*.041,Math.cos(a)*.041,.012).rotation.z=-a;
  }
  const needle=new THREE.Group();
  dial.add(needle);
  part(needle,new THREE.BoxGeometry(.005,.042,.003),ink,0,.013,.016);
  part(dial,new THREE.SphereGeometry(.008,12,8),BRASS,0,0,.018);
  g.userData.needle=needle;
  if(type===0){
    // Nautilus: segmented enamel shell around the ink reservoir.
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      part(g,new THREE.TorusGeometry(.111,.005,8,24,Math.PI),i%2?BRASS:CREAM,0,.13,-.08).rotation.y=a;
    }
    part(g,new THREE.CylinderGeometry(.034,.051,.022,24),BRASS,0,.244,-.08);
    part(g,new THREE.CylinderGeometry(.025,.025,.009,20),ink,0,.258,-.08);
    for(let i=0;i<5;i++)hoop(g,.087,.006,i===2?ink:BRASS,0,0,-.04-i*.033);
    tube([[-.05,0,.01],[-.145,.01,-.11],[-.127,.04,-.3],[-.06,.02,-.43]],.014,CREAM);
  }else if(type===1){
    for(let i=0;i<5;i++)hoop(g,.061,.009,i%2?BRASS:ink,0,0,.063-i*.043);
    for(const s of [-1,1]){
      tube([[0,.032,-.17],[s*.14,.065,-.29],[s*.2,.04,-.47],[s*.24,0,-.61]],.013,BRASS);
      hoop(g,.058,.009,CREAM,s*.295,0,-.8).rotation.y=Math.PI/2;
    }
  }else if(type===2){
    for(const s of [-1,1]){
      tube([[s*.04,0,-.18],[s*.11,.045,-.41],[s*.075,.06,-.81],[s*.04,.02,-1.13]],.018,CREAM);
      for(let i=0;i<5;i++)hoop(g,.023,.005,ink,s*(.105-.006*i),.055,-.48-i*.065);
    }
    hoop(g,.058,.009,BRASS,0,.105,-.86);
    part(g,new THREE.SphereGeometry(.009,12,8),ink,0,.104,-.86);
  }else if(type===5){
    for(let i=0;i<5;i++){
      const z=-.05-i*.045;
      part(g,new THREE.BoxGeometry(.126,.022,.023),i===2?ink:CREAM,0,.117,z).rotation.x=.32;
    }
    for(const s of [-1,1])tube([[s*.04,.02,.025],[s*.085,.132,-.04],[s*.08,.14,-.24],[s*.04,.06,-.35]],.011,BRASS);
    hoop(g,.081,.009,BRASS,-.085,.04,-.14).rotation.y=Math.PI/2;
  }else{
    for(let i=0;i<10;i++){
      const a=Math.PI*i/5;
      const line=[[.08,.015],[.135,-.1],[.12,-.32],[.175,-.485],[.186,-.535]];
      tube(line.map(([r,z])=>[r*Math.cos(a),r*Math.sin(a),z]),.011,i%2?ink:CREAM);
    }
    hoop(g,.138,.009,BRASS,0,0,-.4);
    hoop(g,.165,.009,ink,0,0,-.47);
  }
}

/* ------------------------------------------------------------------ Gicleur */

export function makeSquirter(inkColor) {
  const g = new THREE.Group();
  const inkMat = inkMaterial(new THREE.Color(inkColor));
  const body = cyl(0.075, 0.09, 0.5, 16, SHELL);
  body.position.z = -0.18;
  g.add(body);
  const nozzle = cyl(0.03, 0.06, 0.18, 12, BRASS);
  nozzle.position.z = -0.5;
  g.add(nozzle);
  const tip = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 16), BRASS);
  tip.position.z = -0.59;
  g.add(tip);
  for (let i=0;i<3;i++) {
    const band = cyl(.093,.093,.025,24,i===1 ? inkMat : CREAM);
    band.position.z = -.26 - i*.058;
    g.add(band);
  }
  const cage = new THREE.Mesh(new THREE.TorusGeometry(.111,.008,10,40),BRASS);
  cage.rotation.x=Math.PI/2;
  cage.position.set(0,.13,-.08);
  g.add(cage);
  // glass ink tank on top
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), glassMaterial());
  tank.position.set(0, 0.13, -0.08);
  g.add(tank);
  const ink = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), inkMat);
  ink.position.copy(tank.position);
  ink.position.y -= 0.015;
  g.add(ink);
  const neck = cyl(0.025, 0.025, 0.06, 8, BRASS);
  neck.rotation.x = 0;
  neck.position.set(0, 0.06, -0.08);
  g.add(neck);
  // grip
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.08), DARK);
  gr.position.set(0, -0.1, 0.02);
  gr.rotation.x = 0.25;
  g.add(gr);
  // fins
  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.16), inkMat);
    fin.position.set(s * 0.085, 0.02, -0.25);
    g.add(fin);
  }
  // back cap so the gun does not look hollow from the third-person camera
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), SHELL);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.07;
  cap.scale.z = 0.5;
  g.add(cap);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.62);
  g.add(muzzle);
  g.userData = { muzzle, ink, inkMats: [inkMat], grips: [grip(0, -0.1, 0.02, 0, 1, -0.25)] };
  return g;
}

/* ------------------------------------------------------------------ Rouleau */

export const ROLLER_DRUM_Z = -0.8;
export const ROLLER_DRUM_R = 0.19;

export function makeRoller(inkColor) {
  // A captive ink sphere inside a brass gyroscope, suspended between forked rails.
  const g = new THREE.Group();
  const mat = inkMaterial(new THREE.Color(inkColor));
  const drum = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.072,.2,.08),SHELL);
  handle.position.set(0,-.12,0);
  handle.rotation.x=.25;
  g.add(handle);
  drum.position.z = ROLLER_DRUM_Z;
  g.add(drum);
  const ink = new THREE.Mesh(new THREE.IcosahedronGeometry(.12, 3), mat);
  ink.position.copy(drum.position);
  g.add(ink);
  for (let i=0; i<3; i++) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(.164+i*.033,.013,10,48), [mat,BRASS,CREAM][i]);
    hoop.rotation.set(i*.84, i*.46, 0);
    drum.add(hoop);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(.034,12,8), i===1 ? CREAM : mat);
    moon.position.x = .164+i*.033;
    hoop.add(moon);
  }
  for(const side of [-1,1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0,0,-.26),new THREE.Vector3(.17*side,0,-.46),
      new THREE.Vector3(.27*side,0,-.63),new THREE.Vector3(.255*side,0,-.8)]);
    const fork = new THREE.Mesh(new THREE.TubeGeometry(curve,24,.03,10,false),SHELL);
    g.add(fork);
    const strip = new THREE.Mesh(new THREE.TubeGeometry(curve,24,.008,8,false),mat);
    strip.position.y=.029;
    g.add(strip);
    const hub = cyl(.046,.046,.08,16,BRASS);
    hub.rotation.y=Math.PI/2;
    hub.position.set(.255*side,0,-.8);
    g.add(hub);
  }
  for(const [z,r,h,m] of [[-.12,.056,.48,DARK],[-.22,.075,.22,CREAM],[-.14,.079,.04,BRASS],[-.24,.081,.065,mat],[-.35,.082,.05,SHELL]]) {
    const part=cyl(r,r,h,18,m);
    part.position.z=z;
    g.add(part);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.z=-1;
  g.add(muzzle);
  g.userData={muzzle,ink,drum,drumRadius:ROLLER_DRUM_R,drumZ:ROLLER_DRUM_Z,drumWidth:.56,
    inkMats:[mat],grips:[grip(0,0,.04,0,0,1),grip(0,0,-.16,0,0,1)]};
  return g;
}

export function makeCharger(inkColor) {
  const g = new THREE.Group();
  const col = new THREE.Color(inkColor);
  const inkMat = inkMaterial(col);

  // receiver
  const recv = cyl(0.06, 0.068, 0.36, 14, SHELL);
  recv.position.z = -0.12;
  g.add(recv);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), SHELL);
  back.rotation.x = Math.PI / 2;
  back.position.z = 0.06;
  back.scale.z = 0.6;
  g.add(back);
  // long thin barrel with brass bands and a flared tip
  const barrel = cyl(0.022, 0.03, 0.86, 10, SHELL);
  barrel.position.z = -0.73;
  g.add(barrel);
  for (const z of [-0.32, -0.6, -0.88]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 14), BRASS);
    band.position.z = z;
    g.add(band);
  }
  const tipCone = cyl(0.04, 0.022, 0.07, 12, BRASS);
  tipCone.position.z = -1.19;
  g.add(tipCone);
  const tipRing = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 8, 16), inkMat);
  tipRing.position.z = -1.225;
  g.add(tipRing);
  // ink feed pipe under the barrel
  const pipe = cyl(0.009, 0.009, 0.6, 6, BRASS);
  pipe.position.set(0, -0.04, -0.6);
  g.add(pipe);

  // glass charge tank on top: the ink column rises with the charge
  const TANK_H = 0.24, TANK_R = 0.062;
  const tankY = 0.065;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(TANK_R + 0.012, TANK_R + 0.012, 0.025, 16), BRASS);
  base.position.set(0, tankY, -0.1);
  g.add(base);
  const inkGeo = new THREE.CylinderGeometry(TANK_R - 0.012, TANK_R - 0.012, TANK_H - 0.02, 14);
  inkGeo.translate(0, (TANK_H - 0.02) / 2, 0); // base at y = 0 so scale.y fills from the bottom
  const chargeInk = new THREE.Mesh(inkGeo, inkMat);
  chargeInk.position.set(0, tankY + 0.012, -0.1);
  chargeInk.scale.y = 0.04;
  g.add(chargeInk);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(TANK_R, TANK_R, TANK_H, 16), glassMaterial());
  glass.position.set(0, tankY + 0.012 + TANK_H / 2, -0.1);
  glass.renderOrder = 2;
  g.add(glass);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(TANK_R + 0.008, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), BRASS);
  lid.position.set(0, tankY + 0.012 + TANK_H, -0.1);
  lid.scale.y = 0.45;
  g.add(lid);
  // graduations
  for (let i = 1; i <= 3; i++) {
    const mark = new THREE.Mesh(new THREE.TorusGeometry(TANK_R + 0.002, 0.004, 4, 18), CREAM);
    mark.rotation.x = Math.PI / 2;
    mark.position.set(0, tankY + 0.012 + (TANK_H * i) / 4, -0.1);
    g.add(mark);
  }

  // small ink bulb at the back (ammo), stock, grips
  const ink = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), inkMat);
  ink.position.set(0, 0.075, 0.07);
  g.add(ink);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.26), DARK);
  stock.position.set(0, -0.05, 0.2);
  stock.rotation.x = -0.22;
  g.add(stock);
  const butt = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.17, 0.045), CREAM);
  butt.position.set(0, -0.085, 0.335);
  butt.rotation.x = -0.1;
  g.add(butt);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.07), DARK);
  gr.position.set(0, -0.12, -0.02);
  gr.rotation.x = 0.25;
  g.add(gr);
  const fore = cyl(0.04, 0.04, 0.2, 10, DARK);
  fore.position.set(0, -0.012, -0.44);
  g.add(fore);
  // ring sight
  const sight = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 14), BRASS);
  sight.position.set(0, 0.06, -0.86);
  g.add(sight);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -1.24);
  g.add(muzzle);

  // charge glow at the muzzle (hidden until the model drives it)
  const glow = new THREE.Group();
  glow.position.copy(muzzle.position);
  const glowCol = col.clone().lerp(_white, 0.35);
  const coreMat = new THREE.MeshBasicMaterial({ color: glowCol.clone(), fog: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), coreMat);
  glow.add(core);
  const haloMat = new THREE.SpriteMaterial({
    map: softDotTexture(), color: glowCol.clone(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(0.5);
  glow.add(halo);
  glow.visible = false;
  glow.scale.setScalar(0.001);
  glow.traverse((o) => { o.userData.noShadow = true; });
  g.add(glow);

  g.userData = {
    muzzle, ink, chargeInk, glow,
    inkMats: [inkMat], glowMats: [coreMat, haloMat],
    grips: [grip(0, -0.12, -0.02, 0, 1, -0.25), grip(0, -0.012, -0.44, 0, 0, 1)],
  };
  return g;
}

/* -------------------------------------------------------------- Mitraillette */

/** Compact ink SMG, one-handed: boxy body, short barrel, side drum of ink, stubby magazine. */
export function makeSmg(inkColor) {
  const g = new THREE.Group();
  const inkMat = inkMaterial(new THREE.Color(inkColor));
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.34), SHELL);
  body.position.set(0, 0.03, -0.14);
  g.add(body);
  const top = cyl(0.05, 0.05, 0.34, 12, SHELL);
  top.position.set(0, 0.09, -0.14);
  g.add(top);
  const barrel = cyl(0.026, 0.03, 0.16, 10, BRASS);
  barrel.position.set(0, 0.06, -0.38);
  g.add(barrel);
  // perforated shroud rings
  for (const z of [-0.33, -0.38, -0.43]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 14), DARK);
    ring.position.set(0, 0.06, z);
    g.add(ring);
  }
  // glass ink drum on the left side
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 18), glassMaterial());
  drum.rotation.z = Math.PI / 2;
  drum.position.set(-0.085, 0.04, -0.14);
  g.add(drum);
  const ink = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 10), inkMat);
  ink.scale.x = 0.42;
  ink.position.copy(drum.position);
  g.add(ink);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.075, 8), BRASS);
  hub.rotation.z = Math.PI / 2;
  hub.position.copy(drum.position);
  g.add(hub);
  // ink stripe, sights, magazine, grip, folded stock stub
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.022, 0.2), inkMat);
  stripe.position.set(0, 0.0, -0.16);
  g.add(stripe);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.03, 0.02), BRASS);
  sight.position.set(0, 0.15, -0.28);
  g.add(sight);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.07), DARK);
  mag.position.set(0, -0.09, -0.2);
  mag.rotation.x = -0.15;
  g.add(mag);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.075), DARK);
  gr.position.set(0, -0.1, 0.0);
  gr.rotation.x = 0.25;
  g.add(gr);
  const stub = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.07), CREAM);
  stub.position.set(0, 0.04, 0.06);
  g.add(stub);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.06, -0.47);
  g.add(muzzle);
  g.userData = { muzzle, ink, inkMats: [inkMat], grips: [grip(0, -0.1, 0.0, 0, 1, -0.25)] };
  return g;
}

/* ------------------------------------------------------------------ Tromblon */

/** Blunderbuss: short fat flared cannon that lobs a ball of ink (visible in the mouth: userData.ball). */
export function makeBlaster(inkColor) {
  const g = new THREE.Group();
  const inkMat = inkMaterial(new THREE.Color(inkColor));
  const breech = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), SHELL);
  breech.scale.z = 1.15;
  breech.position.z = -0.04;
  g.add(breech);
  // flared barrel (lathe profile along -Z)
  const prof = [[0.1, 0], [0.095, 0.12], [0.1, 0.26], [0.125, 0.36], [0.175, 0.44], [0.19, 0.46], [0.175, 0.47], [0.14, 0.45]];
  const lathe = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  const barrelMat = SHELL.clone();
  barrelMat.side = THREE.DoubleSide;
  const barrel = new THREE.Mesh(lathe, barrelMat);
  barrel.rotation.x = -Math.PI / 2; // +Y of the lathe → -Z
  barrel.position.z = -0.08;
  g.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 8, 28), BRASS);
  lip.position.z = -0.545;
  g.add(lip);
  for (const z of [-0.12, -0.32]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.014, 8, 22), BRASS);
    band.position.z = z;
    g.add(band);
  }
  // the next ball of ink, sitting in the mouth
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 12), inkMat);
  ball.position.z = -0.47;
  g.add(ball);
  // small ink gauge on top, fuse cap at the back
  const gauge = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), glassMaterial());
  gauge.position.set(0, 0.14, -0.06);
  g.add(gauge);
  const ink = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), inkMat);
  ink.position.copy(gauge.position);
  g.add(ink);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), BRASS);
  cap.position.z = 0.1;
  g.add(cap);
  const gr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.085), DARK);
  gr.position.set(0, -0.16, 0.0);
  gr.rotation.x = 0.25;
  g.add(gr);
  const fore = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.16), DARK);
  fore.position.set(0, -0.125, -0.26);
  g.add(fore);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.56);
  g.add(muzzle);
  g.userData = {
    muzzle, ink, ball, inkMats: [inkMat], ownMats: [barrelMat],
    grips: [grip(0, -0.16, 0.0, 0, 1, -0.25), grip(0, -0.125, -0.26, 0, 0, 1)],
  };
  return g;
}

/* ------------------------------------------------------------- Bombe d'encre */

/** Round ink bomb, centred on the origin (thrown, so no grip). userData.spark = glowing fuse tip. */
export function makeBomb(inkColor) {
  const g = new THREE.Group();
  const col = new THREE.Color(inkColor);
  const inkMat = inkMaterial(col);
  inkMat.emissiveIntensity = 0.4;
  const R = 0.17;
  const ink = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), inkMat);
  g.add(ink);
  // glass shell highlight + brass equator band
  const glass = glassMaterial();
  glass.opacity = 0.16;
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 20, 14), glass);
  g.add(shell);
  const band = new THREE.Mesh(new THREE.TorusGeometry(R * 1.05, 0.014, 8, 28), BRASS);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), BRASS);
    rivet.position.set(Math.cos(a) * R * 1.09, 0, Math.sin(a) * R * 1.09);
    g.add(rivet);
  }
  // valve on top
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.06, 12), BRASS);
  neck.position.y = R * 1.05;
  g.add(neck);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 6, 16), SHELL);
  wheel.rotation.x = Math.PI / 2;
  wheel.position.y = R * 1.05 + 0.045;
  g.add(wheel);
  // curly fuse
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, R * 1.05 + 0.03, 0),
    new THREE.Vector3(0.01, R * 1.05 + 0.1, 0.0),
    new THREE.Vector3(0.06, R * 1.05 + 0.15, 0.02),
    new THREE.Vector3(0.1, R * 1.05 + 0.13, 0.05),
  ]);
  const fuse = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.011, 6), DARK);
  g.add(fuse);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, fog: false });
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), sparkMat);
  spark.position.copy(curve.getPoint(1));
  g.add(spark);
  const haloMat = new THREE.SpriteMaterial({
    map: softDotTexture(), color: 0xffd27a, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(0.22);
  spark.add(halo);

  const muzzle = new THREE.Object3D();
  g.add(muzzle);
  g.userData = { muzzle, ink, spark, radius: R * 1.07, inkMats: [inkMat], grips: [] };
  return g;
}

export const WEAPON_MESH_BUILDERS = [makeSquirter, makeRoller, makeCharger];
/** Builders indexed by `weaponType` (3 = bombe, 4 = spéciale : pas d'arme en main). */
const LEGACY = { 0: makeSquirter, 1: makeRoller, 2: makeCharger, 5: makeSmg, 6: makeBlaster, 7:()=>relic(7), 8:()=>relic(8), 9:()=>relic(9), 10:()=>relic(10) };
/** ?ancien=1 garde l'arsenal précédent (version jouable de secours). */
export const LEGACY_ARSENAL = URLP.has('ancien');
/** Builders indexés par weaponType : (inkColor, skin, { fp }) -> Group. */
export const WEAPON_MESH_BY_TYPE = Object.fromEntries(Object.entries(LEGACY).map(([t, f]) => [t,
  (ink, skin = 0, opts = {}) => (!LEGACY_ARSENAL && hasArsenal(+t) ? makeArsenalWeapon(+t, ink, skin, opts) : f(ink))]));
for (const t of [11, 12, 13, 14, 15]) WEAPON_MESH_BY_TYPE[t] = WEAPON_MESH_BY_TYPE[5]; // jamais dessiné : poissons.js fournit toujours le modèle
export const isArsenal = (t) => !LEGACY_ARSENAL && hasArsenal(+t);

export function batchWeapon(mesh) {
  // Merge within moving subassemblies without freezing their transforms.
  if(mesh.userData.animate) for(const child of mesh.children){
    if(child.isGroup) batchWeapon(child);
  }
  // Animate the gauge, ink and rotating groups independently.
  const moving=new Set(Object.values(mesh.userData).flat());
  const batches=new Map();
  for(const child of mesh.children){
    if(!child.isMesh || child.children.length || moving.has(child) || child.material.transparent)continue;
    if(!batches.has(child.material))batches.set(child.material,[]);
    batches.get(child.material).push(child);
  }
  for(const [material,parts] of batches){
    if(parts.length<2)continue;
    const indexed=parts.every(p=>p.geometry.index);
    const geometries=parts.map(part=>{
      part.updateMatrix();
      const geo=!indexed && part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
      return geo.applyMatrix4(part.matrix);
    });
    const merged=mergeGeometries(geometries);
    if(merged){
      for(const part of parts){part.removeFromParent();part.geometry.dispose();}
      mesh.add(new THREE.Mesh(merged,material));
    }
    for(const geo of geometries)geo.dispose();
  }
}

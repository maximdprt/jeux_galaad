import {marine, swimmer} from './fleet.js';
import {KO_BURST, KO_END, relativeMatrix} from './poulpe.js';
import {CREW} from './crew.js';
import * as THREE from 'three';
import { softDotTexture, nameTagCanvas, drawNameTag } from '../util/textures.js';
import { damp, makeTangent, clamp } from '../util/math.js';
import { WEAPON_MESH_BY_TYPE, setWeaponInk, batchWeapon } from './weaponMeshes.js';

/*
 * Poulpe à la 3e personne : orientation, arme en main, KO, bulle de protection, étiquette.
 * Le mouvement du squelette est dans poulpe.js.
 *   new OctopusModel(color, name, weaponType) puis setHero(id)
 *   update(dt, pos, up, look, { grounded, hook, charge, ground, normal, move, protect, aiming })
 *   fire(type) hit() die(dirMonde) revive() muzzleWorld(out, main) ropeOrigin(out, cible) setHealth(f) dispose()
 * onBurst : appelé une fois quand la silhouette éclate (KO_BURST après die), pour fx.ko.
 * Repère de `body` : +Y = haut, -Z = devant, +X = droite. Le sol est à y = groundY (≈ -0.55).
 */

const COLLIDER_R = 0.55;
const DROPS = 12;
const GRIP_LEFT_X = -.86; // second Dauphin, tant que l'arme ne fournit pas muzzles

const _a = new THREE.Vector3();
const _c = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _col = new THREE.Color();
const NO_TURN = new THREE.Quaternion();

const toHex = c => '#' + _col.set(c).getHexString();

let SHARED = null;
/** Géométries communes à tous les poulpes, gardées pour la durée de la page. */
function shared() {
  if (SHARED) return SHARED;
  const dirs = [];
  for (let i = 0; i < DROPS; i++) { // spirale de Fibonacci : gouttes réparties sans hasard
    const y = 1 - 2 * (i + .5) / DROPS, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    dirs.push(new THREE.Vector3(Math.cos(a) * r, y * .8 + .35, Math.sin(a) * r).multiplyScalar(.8 + (i * 7 % 5) * .13));
  }
  return SHARED = {
    ring: new THREE.RingGeometry(.48, .525, 32),
    plane: new THREE.PlaneGeometry(1.7, 1.7),
    bubble: new THREE.SphereGeometry(.92, 22, 14),
    drop: new THREE.IcosahedronGeometry(.13, 2),
    dirs,
  };
}

/** Bulle de protection : contour lumineux, centre presque vide pour garder la silhouette lisible. */
function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {uK: {value: 0}, uTime: {value: 0}, uColor: {value: new THREE.Color(0x8ff4ff)}},
    vertexShader: 'varying vec3 vN;varying vec3 vV;varying float vY;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-p.xyz;vY=position.y;gl_Position=projectionMatrix*p;}',
    fragmentShader: 'uniform float uK;uniform float uTime;uniform vec3 uColor;varying vec3 vN;varying vec3 vV;varying float vY;void main(){float f=1.-abs(dot(normalize(vN),normalize(vV)));float rim=smoothstep(.62,.97,f);float band=smoothstep(.93,1.,sin(vY*5.-uTime*3.));gl_FragColor=vec4(uColor*(rim*.85+band*.10*f),1.)*uK;}',
  });
}

class ActorGroup extends THREE.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

export class OctopusModel {
  constructor(color = '#ff6b55', name = '', weaponType = 0, skin = 0) {
    const S = shared();
    this.color = toHex(color);
    this.root = new ActorGroup();
    this.root.name = 'octopus';
    this.body = new THREE.Group(); // orienté : +Y = haut, -Z = devant
    this.root.add(this.body);

    this.teamRing = new THREE.Mesh(S.ring, new THREE.MeshBasicMaterial({color: this.color, side: THREE.DoubleSide}));
    this.teamRing.rotation.x = -Math.PI / 2;
    this.teamRing.position.y = -.49;
    this.body.add(this.teamRing);
    this.contact = new THREE.Mesh(S.plane,
      new THREE.MeshBasicMaterial({map: softDotTexture(), color: 0x112036, transparent: true, opacity: .58, depthWrite: false}));
    this.contact.position.z = -.015;
    this.teamRing.add(this.contact);

    this.bubble = new THREE.Mesh(S.bubble, bubbleMaterial());
    this.bubble.visible = false;
    this.bubble.renderOrder = 5;
    this.body.add(this.bubble);
    this.drops = new THREE.InstancedMesh(S.drop, new THREE.MeshStandardMaterial({color: this.color, roughness: .18, emissive: this.color, emissiveIntensity: .35}), DROPS);
    this.drops.visible = false;
    this.drops.frustumCulled = false;
    this.root.add(this.drops);

    this.avatar = null;
    this.weaponByType = {};
    this.weapons = [];
    this.weaponIndex = WEAPON_MESH_BY_TYPE[weaponType | 0] ? weaponType | 0 : 0;
    this._equip(this.weaponIndex, skin | 0);
    this._buildTag(name);

    this.upS = new THREE.Vector3(0, 1, 0);
    this.fwdS = new THREE.Vector3(0, 0, -1);
    this.lastPos = new THREE.Vector3();
    this.koDir = new THREE.Vector3(0, 0, 1);
    this.hookPoint = new THREE.Vector3();
    this.hookSeen = 0;
    this.hookDir = new THREE.Vector3();
    this.onBurst = null;
    // État transmis au squelette, réutilisé à chaque image.
    this.state = {
      pos: new THREE.Vector3(), quat: this.body.quaternion, vel: new THREE.Vector3(),
      grounded: true, groundY: -COLLIDER_R, slopeX: 0, slopeZ: 0, pitch: 0,
      weapon: null, type: this.weaponIndex, move: null, glide: null, wall: null, hook: null, hooking: false, charge: 0, aiming: false,
    };
    this.time = 0;
    this.flash = 0;
    this.shield = 0;
    this.deathT = -1;
    this.initialized = false;
  }

  _buildTag(name) {
    this.name = name;
    this.tag = null;
    this.tagHolder = new THREE.Group();
    this.root.add(this.tagHolder);
    if (!name) return;
    this.tagCanvas = nameTagCanvas(name, this.color, 1);
    this.tagTex = new THREE.CanvasTexture(this.tagCanvas);
    this.tagTex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
    // Keep the label texture static. Updating the life bar requires only
    // one float instead of rasterizing and uploading a new canvas on each hit.
    this.hpUniform={value:1};
    this.tag.material.onBeforeCompile=shader=>{
      shader.uniforms.uHp=this.hpUniform;
      shader.fragmentShader='uniform float uHp;\n'+shader.fragmentShader.replace('#include <map_fragment>',[
        '#include <map_fragment>',
        'vec2 px=vec2(vMapUv.x,1.0-vMapUv.y)*vec2(256.0,72.0);',
        'if(uHp<1.0 && px.x>58.0 && px.x<198.0 && px.y>52.0 && px.y<64.0){',
        '  vec4 bar=vec4(.001,.003,.009,.75);',
        '  if(px.x>60.0 && px.x<60.0+136.0*uHp && px.y>54.0 && px.y<62.0)',
        '    bar=uHp>.35?vec4(.205,1.,.445,1.):vec4(1.,.102,.156,1.);',
        '  diffuseColor=vec4(bar.rgb,bar.a*opacity);',
        '}'
      ].join('\n'));
    };
    this.tag.scale.set(2.2, 0.62, 1);
    this.tag.renderOrder = 10;
    this.tagHolder.add(this.tag);
  }

  /* ------------------------------------------------------------ équipement */

  setHero(id) {
    if (id === this.hero) return;
    this.hero = id;
    this.avatar?.dispose();
    this.avatar = swimmer(id);
    if (this.avatar) this.body.add(this.avatar.root);
    this.drops.material.color.set(CREW[id][1]);
    this.drops.material.emissive.set(CREW[id][1]);
    this.initialized = false;
  }

  _equip(type, variant = 0) {
    const active = this.weaponByType[type];
    // skin changé (modèle Blender ou arsenal procédural de repli) : on reconstruit l'arme
    if (active && (active.userData.skin ?? 0) !== variant && (active.userData.marine || active.userData.family)) {
      active.removeFromParent();
      disposeWeapon(active);
      this.weapons.splice(this.weapons.indexOf(active), 1);
      delete this.weaponByType[type];
    }
    if (!this.weaponByType[type]) {
      const w = marine(type, variant) || WEAPON_MESH_BY_TYPE[type](new THREE.Color(this.color), variant);
      batchWeapon(w);
      w.visible = false;
      w.traverse(o => { o.castShadow = false; });
      this.body.add(w);
      w.userData.setCouleur?.(this.color);
      this.weaponByType[type] = w;
      this.weapons.push(w);
    }
    this.weaponByType[type].visible = true;
  }

  setWeaponType(i, variant = 0) {
    i |= 0;
    if (!WEAPON_MESH_BY_TYPE[i]) i = 0;
    if (i === this.weaponIndex && (this.weaponByType[i]?.userData.skin ?? 0) === variant) return;
    this.weaponByType[this.weaponIndex].visible = false;
    this.weaponIndex = i;
    this._equip(i, variant);
  }

  setColor(hex) {
    const c = toHex(hex);
    if (c === this.color) return;
    this.color = c;
    this.teamRing.material.color.set(c);
    for (const w of this.weapons) { setWeaponInk(w, c); w.userData.setCouleur?.(c); }
    if (this.tag) {
      drawNameTag(this.tagCanvas, this.name, c, 1);
      this.tagTex.needsUpdate = true;
    }
  }

  setHealth(h) {
    if (this.tag) this.hpUniform.value = clamp(h, 0, 1);
  }

  /* ------------------------------------------------------------ signaux du jeu */

  hit() { this.flash = 1; this.avatar?.hit(); }
  fire(type = this.weaponIndex) { this.avatar?.fire(type); }

  /** @param dir direction monde du coup fatal ; par défaut le poulpe part en arrière. */
  die(dir) {
    if (this.deathT >= 0) return;
    this.deathT = 0;
    this.burst = false;
    if (dir) this.koDir.copy(dir).applyQuaternion(_q.copy(this.body.quaternion).invert()).setY(0).normalize();
    else this.koDir.set(0, 0, 1);
    this.avatar?.die(this.koDir);
    this.bubble.visible = this.teamRing.visible = this.tagHolder.visible = false;
  }

  revive() {
    this.deathT = -1;
    this.root.visible = true;
    this.body.visible = true;
    this.drops.visible = false;
    this.tagHolder.visible = true;
    this.initialized = false;
    this.flash = 0;
    this.shield = 0;
    this.avatar?.spawn();
  }

  /** Bouche du canon en coordonnées monde. main : 1 = arme de gauche des Dauphins. */
  /** Départ du tuyau de l'Orque, dans le monde. */
  emboutWorld(out) {
    const w = this.weaponByType[this.weaponIndex], node = w?.userData.embout;
    if (!node) return null;
    w.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(relativeMatrix(node, w, _m)).applyMatrix4(w.matrixWorld);
  }

  muzzleWorld(out, main = 0) {
    const w = this.weaponByType[this.weaponIndex], ud = w.userData;
    const node = ud.muzzles?.[main] || ud.muzzle;
    if (!node) return out.copy(this.root.position);
    // Le repère peut être un simple Object3D jamais ajouté à l'arme.
    w.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(relativeMatrix(node, w, _m)).applyMatrix4(w.matrixWorld);
    if (main && this.weaponIndex === 0 && !ud.muzzles) out.addScaledVector(_a.setFromMatrixColumn(w.matrixWorld, 0), GRIP_LEFT_X);
    return out;
  }

  /** Départ de la corde du grappin ; note aussi la cible vers laquelle le corps s'étire. */
  ropeOrigin(out, target) {
    this.hookPoint.copy(target);
    this.hookSeen = 2;
    _c.subVectors(target, out).normalize();
    return out.addScaledVector(this.upS, .02).addScaledVector(_c, .18);
  }

  /* ------------------------------------------------------------ image */

  update(dt, pos, up, look, state) {
    dt = Math.min(dt, .1);
    this.time += dt;
    if (this.deathT >= 0) { this._updateDeath(dt); return; }
    this._orient(dt, pos, up, look, state);
    const s = this.state;
    s.grounded = !!state.grounded;
    s.weapon = this.weaponByType[this.weaponIndex];
    if (s.weapon) s.weapon.visible = true;
    s.type = this.weaponIndex;
    s.move = state.move || null;
    s.glide = state.glide || null;
    s.wall = state.wall || null;
    s.charge = clamp(state.charge || 0, 0, 1);
    s.aiming = !!state.aiming;
    s.hooking = !!state.hook;
    s.hook = null;
    if (s.hooking && this.hookSeen > 0) s.hook = this.hookDir.subVectors(this.hookPoint, pos).applyQuaternion(_q.copy(this.body.quaternion).invert()).normalize();
    this.hookSeen--;

    const avatar = this.avatar;
    if (avatar) {
      if (!this.initialized) avatar.fresh = true;
      avatar.update(dt, s);
      if (this.flash > 0 || this.flashed) {
        this.flash = Math.max(0, this.flash - dt * 9);
        avatar.setFlash(this.flash);
        this.flashed = this.flash > 0;
      }
    }
    this.teamRing.visible = s.grounded;
    this.teamRing.position.y = s.groundY + .06;
    this._updateBubble(dt, !!state.protect);
    this.tagHolder.position.copy(this.upS).multiplyScalar(1.2);
    this.initialized = true;
  }

  _orient(dt, pos, up, look, state) {
    const s = this.state;
    if (this.initialized && pos.distanceToSquared(this.lastPos) > 16) this.initialized = false; // téléportation
    if (this.initialized && dt > 1e-5) s.vel.subVectors(pos, this.lastPos).multiplyScalar(1 / dt);
    else s.vel.set(0, 0, 0);
    this.lastPos.copy(pos);
    this.root.position.copy(pos);
    s.pos.copy(pos);

    if (!this.initialized) this.upS.copy(up);
    this.upS.lerp(up, damp(10, dt)).normalize();
    _fwd.copy(look);
    makeTangent(_fwd, this.upS);
    if (!this.initialized) this.fwdS.copy(_fwd);
    this.fwdS.lerp(_fwd, damp(22, dt));
    makeTangent(this.fwdS, this.upS);
    _right.crossVectors(this.fwdS, this.upS).normalize();
    this.body.quaternion.setFromRotationMatrix(_m.makeBasis(_right, this.upS, _c.copy(this.fwdS).negate()));
    s.pitch = Math.asin(clamp(look.dot(this.upS), -1, 1));

    _q.copy(this.body.quaternion).invert();
    s.vel.applyQuaternion(_q);
    let gy = -COLLIDER_R;
    const planet = state.ground;
    if (planet?.surfaceRadius) {
      _a.subVectors(pos, planet.center);
      const d = _a.length() || 1;
      gy = clamp(planet.surfaceRadius(_a.multiplyScalar(1 / d)) - d, -.95, -.3);
    }
    if (state.grounded) s.groundY += (gy - s.groundY) * (this.initialized ? damp(20, dt) : 1);
    s.slopeX = s.slopeZ = 0;
    if (state.normal && state.grounded) {
      _a.copy(state.normal).applyQuaternion(_q);
      if (_a.y > .5) { s.slopeX = _a.x / _a.y; s.slopeZ = _a.z / _a.y; }
    }
  }

  _updateBubble(dt, protect) {
    this.shield += ((protect ? 1 : 0) - this.shield) * damp(protect ? 12 : 9, dt);
    const b = this.bubble, on = this.shield > .02;
    b.visible = on;
    if (!on) return;
    b.scale.setScalar(.9 + .1 * this.shield + Math.sin(this.time * 4) * .012);
    b.material.uniforms.uK.value = this.shield;
    b.material.uniforms.uTime.value = this.time;
  }

  _updateDeath(dt) {
    this.deathT += dt;
    const t = this.deathT;
    if (t < KO_BURST) {
      this.state.grounded = false;
      this.state.vel.set(0, 0, 0);
      this.state.move = null;
      this.state.hooking = false;
      this.avatar?.update(dt, this.state);
      return;
    }
    if (!this.burst) {
      this.burst = true;
      this.body.visible = false;
      this.drops.visible = true;
      this.drops.quaternion.copy(this.body.quaternion);
      this.onBurst?.(this);
    }
    if (t >= KO_END) { this.root.visible = false; this.drops.visible = false; return; }
    const age = t - KO_BURST, k = age / (KO_END - KO_BURST), spread = .22 + 1.25 * (1 - (1 - k) * (1 - k));
    const dirs = SHARED.dirs;
    for (let i = 0; i < DROPS; i++) {
      _a.copy(dirs[i]).multiplyScalar(spread).addScaledVector(this.koDir, .3 + .5 * k);
      _a.y -= 3 * age * age;
      const size = (1 - k * k) * (.75 + (i % 3) * .4);
      _c.set(size, size * (1.25 - .25 * k), size);
      this.drops.setMatrixAt(i, _m.compose(_a, NO_TURN, _c));
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.avatar?.dispose();
    this.root.parent?.remove(this.root);
    this.contact.material.dispose();
    this.teamRing.material.dispose();
    this.bubble.material.dispose();
    this.drops.material.dispose();
    this.drops.dispose();
    for (const w of this.weapons) disposeWeapon(w);
    if (this.tag) {
      this.tagTex.dispose();
      this.tag.material.dispose();
    }
  }
}

function disposeWeapon(w) {
  const ud = w.userData;
  // Les géométries des modèles Blender sont partagées par tous les joueurs.
  if (ud.marine) ud.ink?.geometry.dispose();
  else w.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  for (const list of [ud.inkMats, ud.glowMats, ud.ownMats]) for (const m of list || []) m.dispose();
}

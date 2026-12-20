import {marine,swimmer} from './fleet.js';
import {headgear,CREW} from './crew.js';
import * as THREE from 'three';
import { softDotTexture, octopusSkinTexture, tentacleSkinTexture, nameTagCanvas, drawNameTag } from '../util/textures.js';
import { addRim } from '../render/shaderMods.js';
import { damp, makeTangent, clamp } from '../util/math.js';
import { WEAPON_MESH_BY_TYPE, setWeaponInk, batchWeapon, LEGACY_ARSENAL } from './weaponMeshes.js';

/*
 * Poulpe à la 3e personne.
 *   new OctopusModel(color, name, weaponType)
 *   update(dt, pos, up, look, { grounded, speed, ground, swimming, rolling, charge })
 *   setColor(hex) setWeaponType(i) setHealth(f) hit() fire() land(impact) jump() die() revive() dispose()
 * Repère de `body` : +Y = haut, -Z = devant, +X = droite. Le sol est à y = groundY (≈ -0.55).
 */

const COLLIDER_R = 0.55;
const N_TENT = 8;
const N_PTS = 12;
const SEG0 = 0.088; // rest length of a tentacle segment
const RING = 8;
const ROOT_R = 0.27;
const ROOT_Y = -0.25;
const HEAD_Y = .095;
const TENT_R0 = .13; // tentacle radius at the root
const TENT_TAPER = 0.74;
const WEAPON_SCALE = 1.1;
const PUDDLE_R = 0.64;
const N_WAKE = 10;
const WAKE_LIFE = 0.6;
const WAKE_STEP = 0.95; // distance swum between two ripples
const COIL_FROM = 0.6; // fraction of a holding arm after which it coils around the grip
const TWO_PI = Math.PI * 2;
const LID_OPEN = 0.8; // eyelid tilted back; rotates forward to blink / squint

// which tentacle holds which grip, per weapon type: [tentacle, gripIndex]
const HOLDS = {
  7:[[0,0]],8:[[0,0]],9:[[0,0]],10:[[0,0]],
  0: LEGACY_ARSENAL ? [[0, 0]] : [[0, 0], [7, 1]], // Dauphins : un pistolet par tentacule avant
  1: [[0, 0], [7, 1]], // Rouleau : les deux tentacules avant
  2: [[1, 0], [0, 1]], // Harpon-charge : détente à droite, fût devant
  5: [[0, 0]], // Mitraillette : à une main
  6: [[1, 0], [0, 1]], // Tromblon : poignée à droite, canon soutenu devant
};

const RING_COS = new Float32Array(RING);
const RING_SIN = new Float32Array(RING);
for (let k = 0; k < RING; k++) {
  RING_COS[k] = Math.cos((k / RING) * TWO_PI);
  RING_SIN[k] = Math.sin((k / RING) * TWO_PI);
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _n = new THREE.Vector3();
const _bn = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _mv = new THREE.Vector3();
const _col = new THREE.Color();
const WHITE = new THREE.Color(0xffffff);

function toHex(c) {
  return '#' + _col.set(c).getHexString();
}

/* ------------------------------------------------------------ shared geometry */

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  // mantle: bulbous dome leaning backward, soft scalloped skirt above the tentacle roots
  const mantle = new THREE.SphereGeometry(0.43, 40, 28);
  mantle.scale(1.0, 1.15, 1.04);
  const p = mantle.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = clamp((y + 0.1) / 0.6, 0, 1);
    z += t * t * 0.2; // the dome leans back
    x *= 1 + t * 0.06;
    if (y < -0.12) {
      const d = -0.12 - y;
      const ang = Math.atan2(x, -z);
      const k = 1 + d * 1.25 + Math.cos(ang * N_TENT - Math.PI) * 0.09 * clamp(d / 0.2, 0, 1);
      x *= k;
      z *= k;
      y = -0.12 - d * 0.82; // flatter underside
    }
    // cheeks: a little fuller in front, under the eyes
    if (z < 0 && y < 0.05 && y > -0.3) z *= 1.04;
    p.setXYZ(i, x, y, z);
  }
  mantle.computeVertexNormals();

  const R = 0.159;
  const eyeBall = new THREE.SphereGeometry(R, 22, 16);
  const pupil = new THREE.SphereGeometry(1, 14, 10);
  const glint = new THREE.SphereGeometry(1, 8, 6);
  const lid = new THREE.SphereGeometry(R * 1.07, 20, 8, 0, TWO_PI, 0, Math.PI * 0.31);
  const bump = new THREE.SphereGeometry(0.105, 16, 12);

  // puddle: unit polar grid, deformed in the vertex shader. y = -1 flags the skirt ring.
  const RHO = [0, 0.22, 0.42, 0.6, 0.74, 0.85, 0.92, 0.965, 0.99, 1.0, 1.0];
  const SEGS = 36;
  const pos = [];
  const idx = [];
  for (let j = 0; j < RHO.length; j++) {
    for (let i = 0; i < SEGS; i++) {
      const a = (i / SEGS) * TWO_PI;
      pos.push(Math.cos(a) * RHO[j], j === RHO.length - 1 ? -1 : 0, Math.sin(a) * RHO[j]);
      if (j < RHO.length - 1) {
        const v0 = j * SEGS + i, v1 = j * SEGS + ((i + 1) % SEGS);
        const v2 = v0 + SEGS, v3 = v1 + SEGS;
        idx.push(v0, v1, v2, v1, v3, v2);
      }
    }
  }
  const puddle = new THREE.BufferGeometry();
  puddle.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  puddle.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  puddle.setIndex(idx);
  puddle.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.2);

  // wake ripple: flat ring in XZ, bent down a little so that scale (s, s², s) follows a small planet
  const ring = new THREE.RingGeometry(0.84, 1.0, 36, 1);
  ring.rotateX(-Math.PI / 2);
  const rp = ring.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const r2 = rp.getX(i) * rp.getX(i) + rp.getZ(i) * rp.getZ(i);
    rp.setY(i, -r2 / 30);
  }

  SHARED = {
    mantle, eyeBall, pupil, glint, lid, bump, puddle, ring, eyeR: R,
    white: new THREE.MeshPhysicalMaterial({ color: 0xfffbf2, emissive:0xfff5ec, emissiveIntensity:.53, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 }),
    pupilMat: new THREE.MeshBasicMaterial({ color: 0x05050f }),
    glintMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  };
  return SHARED;
}

/** One eye: ball, horizontal pupil, glints, eyelid (rotates forward to blink). -Z = looking direction. */
function makeEye(side, lidMat) {
  const S = shared();
  const R = S.eyeR;
  const eye = new THREE.Group();
  const ball = new THREE.Mesh(S.eyeBall, S.white);
  eye.add(ball);
  const pupil = new THREE.Mesh(S.pupil, S.pupilMat);
  pupil.scale.set(R * .43, R * .49, R * .16);
  pupil.position.set(-side*R*.13,0,-R*.96);
  eye.add(pupil);
  const g1 = new THREE.Mesh(S.glint, S.glintMat);
  g1.scale.setScalar(R * 0.15);
  g1.position.set(-side * R * .28, R * .25, -R * 1.095);
  eye.add(g1);
  const g2 = new THREE.Mesh(S.glint, S.glintMat);
  g2.scale.setScalar(R * 0.07);
  g2.position.set(side * R * .09, -R * .21, -R * 1.09);
  eye.add(g2);
  const lid = new THREE.Mesh(S.lid, lidMat);
  lid.rotation.x = LID_OPEN;
  eye.add(lid);
  return { group: eye, lid, pupil, side };
}

/* ------------------------------------------------------------ puddle material */

const PUDDLE_VERT_COMMON = /* glsl */ `
uniform float uTime;
uniform float uOpen;
uniform float uSpeedK;
uniform vec2 uDir;
uniform float uCurv;
uniform float uRadius;
uniform float uHeight;
varying float vGpRho;
vec3 gpPuddle(float rho, float ang, float skirt) {
  vec2 d = vec2(cos(ang), sin(ang));
  float wob = 1.0 + 0.07 * sin(ang * 3.0 + uTime * 2.3) + 0.05 * sin(ang * 5.0 - uTime * 3.1 + 1.7) + 0.025 * sin(ang * 9.0 + uTime * 5.3);
  float along = dot(d, uDir);
  float back = max(0.0, -along);
  // teardrop: long tail behind, slightly pinched sides, round nose
  float tail = 1.0 + uSpeedK * (1.15 * back * back * back - 0.16 * (1.0 - abs(along)) + 0.1 * max(0.0, along));
  tail += uSpeedK * 0.05 * back * sin(ang * 6.0 + uTime * 9.0);
  float R = uRadius * wob * tail * max(uOpen, 0.05);
  vec2 xz = d * rho * R;
  float prof = sqrt(max(0.0, 1.0 - rho * rho * rho * rho));
  float h = uHeight * (1.75 - 0.75 * clamp(uOpen, 0.0, 1.3)) * prof * (1.0 - 0.3 * uSpeedK * back);
  // vaguelettes: rings running outward + a slow cross swell
  float fade = smoothstep(0.0, 0.25, rho) * (1.0 - rho * rho);
  h += sin(rho * R * 21.0 - uTime * 8.0) * 0.011 * fade * (0.7 + 0.9 * uSpeedK);
  h += sin(xz.x * 9.0 + uTime * 3.0) * sin(xz.y * 8.0 - uTime * 2.2) * 0.006 * fade;
  h -= dot(xz, xz) * uCurv * 0.5;
  h -= skirt * 0.07;
  return vec3(xz.x, h, xz.y);
}
`;

function makePuddleMaterial(color) {
  const uniforms = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uSpeedK: { value: 0 },
    uDir: { value: new THREE.Vector2(0, -1) },
    uCurv: { value: 0 },
    uRadius: { value: PUDDLE_R },
    uHeight: { value: 0.15 },
    uRimColor: { value: new THREE.Color(color).lerp(WHITE, 0.35) },
    uFlash: { value: new THREE.Color(0, 0, 0) },
  };
  const m = new THREE.MeshPhysicalMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.32,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.55,
  });
  m.userData.u = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + PUDDLE_VERT_COMMON)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        float gpRho = length(position.xz);
        float gpAng = atan(position.z, position.x);
        vec3 gpP = gpPuddle(gpRho, gpAng, step(position.y, -0.5));
        float gpRr = max(gpRho, 0.06);
        vec3 gpDr = gpPuddle(min(gpRho + 0.02, 1.0), gpAng, 0.0) - gpPuddle(max(gpRho - 0.02, 0.0), gpAng, 0.0);
        vec3 gpDa = gpPuddle(gpRr, gpAng + 0.05, 0.0) - gpPuddle(gpRr, gpAng - 0.05, 0.0);
        vec3 objectNormal = normalize(cross(gpDa, gpDr));
        if (gpRho < 0.01) objectNormal = vec3(0.0, 1.0, 0.0);
        vGpRho = gpRho;`
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = gpP;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform vec3 uFlash;\nvarying float vGpRho;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.9, 1.0, vGpRho);')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 gpView = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(normal, gpView), 0.0, 1.0), 2.4);
          totalEmissiveRadiance += uRimColor * fr * 0.16 + uFlash;
        }`
      );
  };
  m.customProgramCacheKey = () => 'gpPuddle';
  return m;
}

/* ====================================================================== */

class ActorGroup extends THREE.Group {
  updateMatrixWorld(force){
    if(this.visible)super.updateMatrixWorld(force);
  }
}

export class OctopusModel {
  constructor(color = '#ff6b55', name = '', weaponType = 0, skin = 0) {
    this.skin = skin | 0;
    const S = shared();
    this.color = toHex(color);
    this.root = new ActorGroup();
    this.root.name = 'octopus';
    this.body = new THREE.Group(); // oriented: +Y = up, -Z = facing
    this.root.add(this.body);

    // ---- materials
    const rimCol = new THREE.Color(this.color).offsetHSL(0.02, 0.1, 0.1);
    this.skinMat = addRim(
      new THREE.MeshPhysicalMaterial({
        map: octopusSkinTexture(this.color),
        emissive:this.color, emissiveIntensity:.19,
        roughness: .21,
        clearcoat: 0.85,
        clearcoatRoughness: .1,
        sheen: 0.6,
        sheenColor: new THREE.Color(this.color).offsetHSL(0.02, 0, 0.2),
        envMapIntensity: 0.9,
      }),
      rimCol.clone(), 2.4, 0.6
    );
    this.tentMat = addRim(
      new THREE.MeshPhysicalMaterial({
        map: tentacleSkinTexture(this.color),
        emissive:this.color, emissiveIntensity:.12,
        roughness: .24,
        clearcoat: .95,
        clearcoatRoughness: 0.2,
        sheen: 0.4,
        sheenColor: new THREE.Color(this.color).offsetHSL(0.02, 0, 0.2),
        envMapIntensity: 0.9,
      }),
      rimCol.clone(), 2.6, 0.45
    );
    this.puddleMat = makePuddleMaterial(new THREE.Color(this.color));
    this.blobMat = new THREE.MeshPhysicalMaterial({
      color: this.color, emissive: this.color, emissiveIntensity: 0.32,
      roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.55,
    });

    // ---- head: mantle + eyes (squashes, tilts and leans as one piece)
    this.head = new THREE.Group();
    this.head.position.y = HEAD_Y;
    this.body.add(this.head);
    this.teamRing=new THREE.Mesh(new THREE.RingGeometry(.48,.525,32),new THREE.MeshBasicMaterial({color:this.color,side:THREE.DoubleSide}));
    this.teamRing.rotation.x=-Math.PI/2;
    this.teamRing.position.y=-.49;
    this.body.add(this.teamRing);
    this.contact=new THREE.Mesh(new THREE.PlaneGeometry(1.7,1.7),
      new THREE.MeshBasicMaterial({map:softDotTexture(),color:0x112036,transparent:true,opacity:.58,depthWrite:false}));
    this.contact.position.z=-.015;
    this.teamRing.add(this.contact);
    this.mantle = new THREE.Mesh(S.mantle, this.skinMat);
    this.mantle.castShadow = false;
    this.head.add(this.mantle);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = makeEye(s, this.skinMat);
      eye.group.position.set(s * .176, 0.0, -.345);
      eye.yaw = -s * 0.24;
      eye.group.rotation.order = 'YXZ';
      eye.group.rotation.y = eye.yaw;
      this.head.add(eye.group);
      this.eyes.push(eye);
    }

    // ---- weapons in hand
    this.weaponByType = {};
    this.weapons = [];
    this.weaponIndex = WEAPON_MESH_BY_TYPE[weaponType|0] ? weaponType|0 : 0;
    this._equip(this.weaponIndex);
    this.gripW = [new THREE.Vector3(), new THREE.Vector3()];
    this.gripAxisW = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)];
    this.holdOf = new Int8Array(N_TENT).fill(-1);
    this.holdK = new Float32Array(N_TENT);
    this._applyHolds();

    // ---- tentacles
    this._buildTentacles();

    // ---- swim form: ink puddle hugging the ground, two little eyes poking out
    this.puddle = new THREE.Group();
    this.puddle.visible = false;
    this.body.add(this.puddle);
    this.puddleMesh = new THREE.Mesh(S.puddle, this.puddleMat);
    this.puddleMesh.receiveShadow = true;
    this.puddleMesh.frustumCulled = false;
    this.puddle.add(this.puddleMesh);
    this.swimEyes = [];
    for (const s of [-1, 1]) {
      const stalk = new THREE.Group();
      stalk.position.set(s * 0.15, 0, -0.2);
      const bump = new THREE.Mesh(S.bump, this.blobMat);
      bump.position.y = 0.075;
      bump.scale.set(1, 1.25, 1);
      stalk.add(bump);
      const eye = makeEye(s, this.blobMat);
      eye.group.scale.setScalar(0.62);
      eye.group.position.set(0, 0.185, -0.035);
      eye.group.rotation.order = 'YXZ';
      eye.yaw = -s * 0.16;
      eye.group.rotation.y = eye.yaw;
      stalk.add(eye.group);
      this.puddle.add(stalk);
      this.swimEyes.push({ stalk, eye, side: s });
    }

    // ---- wake ripples (world-anchored, drawn relative to root)
    this.wakeColor = new THREE.Color(this.color).lerp(WHITE, 0.42);
    this.wake = [];
    for (let i = 0; i < N_WAKE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: this.wakeColor, transparent: true, opacity: 0, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      });
      const mesh = new THREE.Mesh(S.ring, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.root.add(mesh);
      this.wake.push({ mesh, t: -1, pos: new THREE.Vector3(), s0: 0.3, s1: 0.9 });
    }
    this.wakeNext = 0;
    this.wakeCd = 0;

    // ---- name tag (inside a holder: the game toggles tag.visible, the model hides the holder when swimming)
    this.name = name;
    this.tag = null;
    this.tagHolder = new THREE.Group();
    this.root.add(this.tagHolder);
    if (name) {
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
      this.tagHealth = 1;
    }

    // ---- animation state
    this.upS = new THREE.Vector3(0, 1, 0);
    this.fwdS = new THREE.Vector3(0, 0, -1);
    this.lastPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.moveDir = new THREE.Vector3(0, 0, -1);
    this.time = Math.random() * 10;
    this.squash = 1;
    this.squashV = 0;
    this.swimK = 0; // 0 = octopus, 1 = puddle (spring, may overshoot)
    this.swimV = 0;
    this.swimming = false;
    this.groundY = -COLLIDER_R;
    this.blinkT = 2 + Math.random() * 3;
    this.flash = 0;
    this.walkPhase = Math.random() * 10;
    this.deathT = -1;
    this.initialized = false;
    this.tentInit = false;
    this.recoil = 0;
    this.swing = 0; // roller flick
    this.rollK = 0;
    this.chargeS = 0;
    this.leanF = 0;
    this.leanR = 0;
  }

  /* ------------------------------------------------------------ tentacles */

  _buildTentacles() {
    const nVerts = N_TENT * N_PTS * RING;
    const pos = new Float32Array(nVerts * 3);
    const nor = new Float32Array(nVerts * 3);
    const uv = new Float32Array(nVerts * 2);
    const idx = [];
    for (let t = 0; t < N_TENT; t++) {
      for (let i = 0; i < N_PTS; i++) {
        for (let k = 0; k < RING; k++) {
          const vi = (t * N_PTS + i) * RING + k;
          uv[vi * 2] = i / (N_PTS - 1);
          uv[vi * 2 + 1] = k / RING;
          if (i < N_PTS - 1) {
            const a = vi, b = (t * N_PTS + i) * RING + ((k + 1) % RING);
            const c = a + RING, d = b + RING;
            idx.push(a, b, c, b, d, c);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.5);
    this.tentGeo = geo;
    this.tentMesh = new THREE.Mesh(geo, this.tentMat);
    this.tentMesh.frustumCulled = false;
    this.tentMesh.castShadow = false;
    this.root.add(this.tentMesh); // vertices are written relative to root (root never rotates)

    // simulation state (world space)
    this.pts = [];
    this.prev = [];
    this.rootLocal = [];
    this.outLocal = [];
    this.rootW = [];
    this.sideW = [];
    this.curl = new Float32Array(N_TENT);
    this.segLen = new Float32Array(N_TENT).fill(SEG0);
    this.groundR = new Float32Array(N_TENT);
    this.thick = new Float32Array(N_TENT).fill(1);
    for (let t = 0; t < N_TENT; t++) {
      const a = (t / N_TENT) * TWO_PI + Math.PI / N_TENT;
      const out = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
      this.outLocal.push(out);
      this.rootLocal.push(new THREE.Vector3(out.x * ROOT_R, ROOT_Y, out.z * ROOT_R));
      this.rootW.push(new THREE.Vector3());
      this.sideW.push(new THREE.Vector3());
      // mirrored spirals: right-hand tentacles curl one way, left-hand the other; front/back pairs alternate
      this.curl[t] = (out.x > 0 ? 1 : -1) * (t % 2 === 0 ? 1 : -0.7);
      const arr = [], prv = [];
      for (let i = 0; i < N_PTS; i++) { arr.push(new THREE.Vector3()); prv.push(new THREE.Vector3()); }
      this.pts.push(arr);
      this.prev.push(prv);
    }
    this._targets = new Float32Array(N_TENT * N_PTS * 3);
    this._alpha = new Float32Array(N_TENT * N_PTS);
  }

  _applyHolds() {
    this.holdOf.fill(-1);
    for (const [t, g] of HOLDS[this.weaponIndex] || []) this.holdOf[t] = g;
  }

  /* ------------------------------------------------------------ public API */

  setHero(id){
    if(id===this.hero)return;
    this.removeGear();
    this.hero=id;
    // Keep team ink on arms and weapons, distinctive mantle for each hero.
    this.skinMat.map=octopusSkinTexture(CREW[id][1]);
    this.skinMat.emissive.set(CREW[id][1]);
    this.skinMat.sheenColor.set(CREW[id][1]);
    this.avatar?.dispose();this.avatar=swimmer(id);
    if(this.avatar){
      this.body.add(this.avatar.root);
      // The procedural fallback rig is unused for Blender characters.
      this.head.removeFromParent();
      this.puddle.removeFromParent();
      this.tentMesh.removeFromParent();
      for(const w of this.wake)w.mesh.removeFromParent();
      return;
    }
    this.body.add(this.head,this.puddle);
    this.root.add(this.tentMesh);
    for(const w of this.wake)this.root.add(w.mesh);
    this.gear=headgear(id);
    this.head.add(this.gear);
  }

  removeGear(){
    if(!this.gear)return;
    this.gear.removeFromParent();

    this.gear=null;
  }

  _equip(type,variant=0) {
    const active=this.weaponByType[type];
    // skin changé (modèle Blender ou arsenal procédural de repli) : on reconstruit l'arme
    if(active&&(active.userData.skin??0)!==variant&&(active.userData.marine||active.userData.family)){
      active.removeFromParent();if(active.userData.marine){active.userData.ink.geometry.dispose();active.userData.ink.material.dispose();}
      this.weapons.splice(this.weapons.indexOf(active),1);delete this.weaponByType[type];
    }
    if (!this.weaponByType[type]) {
      const w = marine(type,variant) || WEAPON_MESH_BY_TYPE[type](new THREE.Color(this.color), variant);
      batchWeapon(w);
      w.scale.setScalar(WEAPON_SCALE);
      w.rotation.order = 'YXZ';
      w.visible = false;
      w.traverse(o=>{o.castShadow=false});
      this.body.add(w);
      this.weaponByType[type] = w;
      this.weapons.push(w);
    }
    this.weaponByType[type].visible = true;
  }

  setWeaponType(i,variant=0) {
    i |= 0;
    if (!WEAPON_MESH_BY_TYPE[i]) i = 0; // type inconnu (bombe, spéciale...) : Gicleur
    if (i === this.weaponIndex && (this.weaponByType[i]?.userData.skin??0)===variant) return;
    this.weaponByType[this.weaponIndex].visible = false;
    this.weaponIndex = i;
    this._equip(i,variant);
    this.recoil = 0;
    this.swing = 0;
    this._applyHolds();
  }

  /** @deprecated ancien nom, gardé pour game.js */
  setWeapon(i) { this.setWeaponType(i); }

  setColor(hex) {
    const c = toHex(hex);
    if (c === this.color) return;
    this.color = c;
    this.teamRing.material.color.set(c);
    const sheen = _col.set(c).offsetHSL(0.02, 0, 0.2);
    this.skinMat.map = octopusSkinTexture(CREW[this.hero]?.[1]??c);
    this.skinMat.sheenColor.copy(sheen);
    this.tentMat.map = tentacleSkinTexture(c);
    this.tentMat.emissive.set(c);
    this.tentMat.sheenColor.copy(sheen);
    const rim = _col.set(c).offsetHSL(0.02, 0.1, 0.1);
    this.skinMat.userData.rim.uRimColor.value.copy(rim);
    this.tentMat.userData.rim.uRimColor.value.copy(rim);
    this.puddleMat.color.set(c);
    this.puddleMat.emissive.set(c);
    this.puddleMat.userData.u.uRimColor.value.set(c).lerp(WHITE, 0.35);
    this.blobMat.color.set(c);
    this.blobMat.emissive.set(c);
    this.wakeColor.set(c).lerp(WHITE, 0.42);
    for (const w of this.wake) w.mesh.material.color.copy(this.wakeColor);
    for (const w of this.weapons) setWeaponInk(w, c);
    if (this.tag) {
      drawNameTag(this.tagCanvas, this.name, c, 1);
      this.tagTex.needsUpdate = true;
    }
  }

  setHealth(h) {
    if (!this.tag) return;
    this.hpUniform.value=clamp(h,0,1);
  }

  hit() { this.flash = 1; }
  fire() {
    this.recoil = 1;
    if (this.weaponIndex === 1) this.swing = 1;
  }
  land(impact) { this.squashV -= Math.min(4, impact * 0.25); }
  jump() { this.squashV += 2.2; }

  die() {
    this.deathT = 0;
    for (const w of this.wake) { w.t = -1; w.mesh.visible = false; }
  }
  revive() {
    this.deathT = -1;
    this.root.visible = true;
    this.root.scale.setScalar(1);
    this.initialized = false;
    this.tentInit = false;
    this.swimK = 0;
    this.swimV = 0;
    this.swimming = false;
    this.squash = 1;
    this.squashV = 0;
    this.flash = 0;
    this.recoil = 0;
    this.swing = 0;
    this.rollK = 0;
    this.chargeS = 0;
    this.holdK.fill(0);
    this.puddle.visible = false;
    this.head.visible = true;
    for (const w of this.wake) { w.t = -1; w.mesh.visible = false; }
  }

  /**
   * @param pos world center of the body collider
   * @param up gravity up (unit)
   * @param look aim direction (unit, world)
   * @param state { grounded, speed, ground (Planet|null), swimming, rolling, charge }
   */
  update(dt, pos, up, look, state) {
    if (this.deathT >= 0) {
      this.deathT += dt;
      const k = Math.max(0, 1 - this.deathT / 0.35);
      const wob = 1 + Math.sin(this.deathT * 40) * 0.1;
      this.root.scale.set(Math.max(0.001, k * wob * (1 + (1 - k) * 0.6)), Math.max(0.001, k * k * (2 - wob)), Math.max(0.001, k * wob * (1 + (1 - k) * 0.6)));
      if (k <= 0) this.root.visible = false;
      return;
    }
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const grounded = !!state.grounded;
    const speed = state.speed || 0;
    const speedK = clamp(speed / 10, 0, 1);
    const gp = state.ground || null;

    // ---- velocity from the motion of the root (direction of travel; state only gives the speed)
    if (this.initialized && dt > 1e-5) {
      _a.subVectors(pos, this.lastPos);
      if (_a.lengthSq() > 16) { this.initialized = false; this.tentInit = false; this.vel.set(0, 0, 0); } // teleport / respawn
      else this.vel.lerp(_a.multiplyScalar(1 / dt), damp(18, dt));
    } else this.vel.set(0, 0, 0);
    this.lastPos.copy(pos);
    this.root.position.copy(pos);

    // ---- smooth orientation
    if (!this.initialized) this.upS.copy(up);
    this.upS.lerp(up, damp(10, dt)).normalize();
    _fwd.copy(look);
    makeTangent(_fwd, this.upS);
    if (!this.initialized) this.fwdS.copy(_fwd);
    this.fwdS.lerp(_fwd, damp(14, dt));
    makeTangent(this.fwdS, this.upS);
    _right.crossVectors(this.fwdS, this.upS).normalize();
    _m.makeBasis(_right, this.upS, _c.copy(this.fwdS).negate()); // x = right, y = up, z = -fwd
    this.body.quaternion.setFromRotationMatrix(_m);

    // direction of travel in the tangent plane
    _mv.copy(this.vel).addScaledVector(this.upS, -this.vel.dot(this.upS));
    const tanSpeed = _mv.length();
    if (tanSpeed > 0.6) this.moveDir.lerp(_mv.multiplyScalar(1 / tanSpeed), damp(12, dt)).normalize();
    else if (!this.initialized) this.moveDir.copy(this.fwdS);
    const mvF = this.moveDir.dot(this.fwdS), mvR = this.moveDir.dot(_right);

    // ---- where is the ground under us (body-local y)
    let gy = -COLLIDER_R;
    if (gp) {
      _a.subVectors(pos, gp.center);
      const d = _a.length() || 1;
      gy = clamp(gp.surfaceRadius(_a.multiplyScalar(1 / d)) - d, -0.95, -0.3);
    }
    if (grounded || state.swimming) this.groundY += (gy - this.groundY) * (this.initialized ? damp(20, dt) : 1);

    // ---- swim morph spring (≈ 0.13 s to the first peak, small overshoot)
    const swimming = !!state.swimming;
    if (swimming !== this.swimming) {
      this.swimming = swimming;
      if (!swimming) {
        this.squashV += 4.2; // pop: stretch up when leaving the ink
        this.blinkT = 0.5;
      }
      if (this.initialized) this._spawnWake(0.25, 1.15);
    }
    if (!this.initialized) { this.swimK = swimming ? 1 : 0; this.swimV = 0; }
    {
      const target = swimming ? 1 : 0;
      const n = Math.max(1, Math.ceil(dt * 120));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        this.swimV += ((target - this.swimK) * 900 - this.swimV * 33) * h;
        this.swimK += this.swimV * h;
      }
      if (Math.abs(target - this.swimK) < 0.002 && Math.abs(this.swimV) < 0.02) { this.swimK = target; this.swimV = 0; }
    }
    const kc = clamp(this.swimK, 0, 1);

    // ---- squash & stretch spring
    this.squashV += (1 - this.squash) * 160 * dt;
    this.squashV *= Math.exp(-11 * dt);
    this.squash += this.squashV * dt;
    const breathe = Math.sin(this.time * 2.1) * 0.012;
    const sq = clamp(this.squash + breathe, 0.7, 1.4);

    const pitch = Math.asin(clamp(look.dot(this.upS), -1, 1));
    if (grounded) this.walkPhase += dt * (2 + speed * 1.4);

    // ---- weapon state
    const wType = this.weaponIndex;
    this.recoil = Math.max(0, this.recoil - dt * 8);
    this.swing = Math.max(0, this.swing - dt * 3.6);
    const rolling = wType === 1 && !!state.rolling && grounded && !swimming;
    this.rollK += ((rolling ? 1 : 0) - this.rollK) * damp(16, dt);
    const charge = wType === 2 ? clamp(state.charge || 0, 0, 1) : 0;
    this.chargeS += (charge - this.chargeS) * damp(charge < this.chargeS ? 30 : 22, dt);

    // ---- head: squash, bob, aim pitch, lean into the motion
    const moving = grounded ? speedK : 0;
    const leanF = clamp(mvF * tanSpeed * 0.02, -0.16, 0.24) + this.rollK * 0.16 + this.chargeS * 0.05;
    const leanR = clamp(mvR * tanSpeed * 0.018, -0.2, 0.2);
    this.leanF += (leanF - this.leanF) * damp(9, dt);
    this.leanR += (leanR - this.leanR) * damp(9, dt);
    const bob = Math.sin(this.walkPhase * 2) * 0.035 * moving;
    const head = this.head;
    const flat = 1 - kc * 0.93;
    const wide = 1 + kc * 0.75;
    const xz = wide / Math.sqrt(sq);
    head.scale.set(xz, sq * flat, xz);
    head.position.y = (HEAD_Y + bob + (sq - 1) * 0.22) * (1 - kc) + (this.groundY + 0.06) * kc;
    head.rotation.x = (pitch * 0.3 - this.leanF) * (1 - kc);
    head.rotation.z = -this.leanR * (1 - kc);
    head.visible = kc < 0.72;

    // ---- eyes: aim, blink, squint while charging
    this.blinkT -= dt;
    let blink = 0;
    if (this.blinkT < 0) {
      blink = Math.sin(clamp(-this.blinkT / 0.13, 0, 1) * Math.PI);
      if (this.blinkT < -0.13) this.blinkT = 1.8 + Math.random() * 4;
    }
    const lidRot = LID_OPEN - blink * 1.95 - this.chargeS * 0.75 - this.flash * 0.6;
    const eyePitch = .04 + pitch * 0.4;
    for (const e of this.eyes) {
      e.group.rotation.x = eyePitch;
      e.lid.rotation.x = lidRot;
    }

    // ---- hit flash
    this.flash = Math.max(0, this.flash - dt * 7);
    const fl = this.flash * 0.6;
    this.skinMat.userData.rim.uFlash.value.setScalar(fl);
    this.tentMat.userData.rim.uFlash.value.setScalar(fl);
    this.puddleMat.userData.u.uFlash.value.setScalar(fl);

    // ---- weapon pose + grips
    this.teamRing.visible=grounded&&kc<.45;
    this._poseWeapon(dt, pitch, kc, speed, gp);

    // ---- tentacles
    if(this.avatar){
      this.head.visible=this.tentMesh.visible=false;
      const {root,animate}=this.avatar;
      const air=grounded?0:clamp(this.vel.y/10,-1,1);
      const hook=state.hook?1:0;
      const sprint=clamp((tanSpeed-9)/8,0,1);
      const height=(sq+.075*air)*(1-kc*.47);
      const span=.41/Math.sqrt(height);
      root.visible=true;
      root.scale.set(span,.41*height,span);
      root.position.y=-.55+bob*1.8+this.recoil*.035;
      root.rotation.x=-pitch*.24-this.leanF-.24*sprint-.18*hook+this.recoil*.17+.12*air;
      root.rotation.z=-this.leanR*1.6+Math.sin(this.walkPhase)*moving*.085;
      animate(dt,moving,air,this.recoil,kc,mvR*speedK,hook);
    }else if (kc < 0.6) {
      if (dt > 1e-6 || !this.tentInit) this._simTentacles(dt, grounded, gp, kc, moving);
      this._writeTentacleMesh(kc);
      this.tentMesh.visible = true;
    } else {
      this.tentMesh.visible = false;
      this.tentInit = false; // they burst out of the puddle centre on the way back
    }

    // ---- swim form
    if(this.avatar)this.puddleMesh.visible=false;
    else this._updatePuddle(dt, kc, speed, tanSpeed, mvF, mvR, gp, pitch, blink);

    // ---- name tag (hidden while swimming: we are sneaky)
    this.tagHolder.position.copy(this.upS).multiplyScalar(1.2 + (sq - 1) * 0.3);
    this.tagHolder.visible = true;
    this.initialized = true;
  }

  /* ------------------------------------------------------------ weapon pose */

  _poseWeapon(dt, pitch, kc, speed, gp) {
    const type = this.weaponIndex;
    const w = this.weaponByType[type];
    const ud = w.userData;
    const show = kc < 0.6;
    w.visible = show;
    if (!show) return;
    w.scale.setScalar(WEAPON_SCALE * (1 - kc));
    const t = this.time;
    const sway = Math.sin(t * 1.7) * 0.008;
    if(ud.marine){
      w.position.set(.47,-.15+sway,-.49+this.recoil*.09);w.rotation.set(pitch,0,0);ud.animate(dt,t,this.chargeS,this.recoil);
    }else if(type>=7){
      w.position.set(.5,-.05+sway,-.3+this.recoil*.09);
      w.rotation.set(pitch,0,0);
      ud.animate?.(dt,t,this.chargeS,this.recoil);
    } else if (type === 0) {
      // Gicleur : devant à droite, suit la visée
      w.position.set(0.5, -0.1 + sway, -0.34 + this.recoil * 0.08);
      w.rotation.set(pitch + this.recoil * 0.1, 0.03, 0);
    } else if (type === 5) {
      // Mitraillette : à une main, tenue haut, petit recul nerveux
      w.position.set(0.5, -0.02 + sway, -0.4 + this.recoil * 0.05);
      w.rotation.set(pitch + this.recoil * 0.07, 0.03, -0.12 + this.recoil * 0.05);
    } else if (type === 6) {
      // Tromblon : gros canon calé contre la hanche, grosse ruade au tir
      w.position.set(0.5, -0.12 + sway, -0.3 + this.recoil * 0.2);
      w.rotation.set(pitch + this.recoil * 0.3, 0.03, 0);
    } else if (type === 1 && !ud.drum) {
      // Manta : tenue à deux mains, plonge vers le sol quand on trace un sillage
      const rk = this.rollK;
      w.position.set(0.45 - rk * 0.15, -0.1 + sway - rk * 0.2, -0.36 + this.recoil * 0.1);
      w.rotation.set(pitch * (1 - rk) - rk * 0.35 + this.recoil * 0.15, 0.03, 0);
      if (ud.spin) ud.spin.rotation.z += dt * (2 + this.recoil * 30);
    } else if (type === 1) {
      // Rouleau : en garde (relevé) ou posé au sol devant quand on roule
      const rk = this.rollK;
      const sw = this.swing > 0 ? Math.sin(Math.min(1, (1 - this.swing) * 2.2) * Math.PI) : 0; // flick: down and back up
      const gripY = -0.16, gripZ = -0.34;
      const reach = Math.abs(ud.drumZ) * WEAPON_SCALE;
      const rDrum = ud.drumRadius * WEAPON_SCALE;
      // ground height where the drum touches (follows the curvature of the planet)
      let gyDrum = this.groundY;
      if (gp && rk > 0.01) {
        const ahead = -gripZ + reach * 0.9;
        _a.copy(this.root.position).addScaledVector(this.fwdS, ahead).sub(gp.center);
        const d = _a.length() || 1;
        _a.multiplyScalar(1 / d);
        _b.copy(_a).multiplyScalar(gp.surfaceRadius(_a)).add(gp.center).sub(this.root.position);
        gyDrum = _b.dot(this.upS);
      }
      const rollPitch = Math.asin(clamp((gyDrum + rDrum - gripY) / reach, -0.95, 0.5));
      // guard: carried over the right shoulder, drum up in the air
      const guardPitch = 1.02 + pitch * 0.2;
      const g1 = (1 - rk) * (1 - sw);
      w.position.set(0.4 * (1 - rk) * (1 - sw * 0.75), gripY + (1 - rk) * 0.04 + sway * (1 - rk), gripZ + (1 - rk) * 0.08);
      w.rotation.set(
        guardPitch + (rollPitch - guardPitch) * rk - sw * 1.3 * (1 - rk),
        -0.55 * g1,
        -0.22 * g1
      );
      // the drum spins with the ground speed while rolling, and coasts a little after a flick
      ud.drum.rotation.x -= (speed * rk * dt) / rDrum + sw * dt * 14;
      if (ud.drum.rotation.x < -TWO_PI) ud.drum.rotation.x += TWO_PI;
    } else {
      // Harpon-charge : épaulé à droite, réservoir et lueur suivent la charge
      const c = this.chargeS;
      const tremble = c * c * 0.006;
      w.position.set(
        0.5 + Math.sin(t * 61) * tremble,
        0.08 + sway * 0.6 + Math.sin(t * 47) * tremble,
        -0.25 + this.recoil * 0.14 + c * 0.03
      );
      w.rotation.set(pitch * 0.92 + this.recoil * 0.16, 0.03, -0.06);
      if (ud.chargeInk) ud.chargeInk.scale.y = Math.max(0.04, c);
      const g = ud.glow;
      if (!g) {} else if (c > 0.015) {
        g.visible = true;
        const pulse = c > 0.97 ? 1 + Math.sin(t * 26) * 0.14 : 1;
        g.scale.setScalar((0.25 + c * 1.15) * pulse);
      } else g.visible = false;
    }
    if(this.avatar)return;
    // grips in world space, for the tentacles that hold the weapon
    w.updateMatrix();
    const grips = ud.grips;
    const bq = this.body.quaternion;
    for (let i = 0; i < grips.length && i < 2; i++) {
      this.gripW[i].copy(grips[i].pos).applyMatrix4(w.matrix).applyQuaternion(bq).add(this.root.position);
      this.gripAxisW[i].copy(grips[i].axis).transformDirection(w.matrix).applyQuaternion(bq);
    }
  }

  /* ------------------------------------------------------------ tentacle sim */

  _simTentacles(dt, grounded, gp, kc, moving) {
    const upS = this.upS;
    const bq = this.body.quaternion;
    const center = this.root.position;
    const gy = this.groundY;
    const T = this._targets, A = this._alpha;
    const sub = Math.min(3, Math.max(1, Math.ceil(dt * 90)));
    const h = dt / sub;
    const time = this.time;
    const mv = this.moveDir;
    const vel = this.vel;
    const vl = vel.length();
    const trail = vl > 1e-3 ? Math.min(vl, 14) / vl * 0.014 : 0;
    const NM1 = N_PTS - 1;
    const holding = kc < 0.3;

    // ---- per-frame targets
    for (let t = 0; t < N_TENT; t++) {
      const rootW = this.rootW[t].copy(this.rootLocal[t]).applyQuaternion(bq).add(center);
      const out = _a.copy(this.outLocal[t]).applyQuaternion(bq);
      const side = this.sideW[t].crossVectors(out, upS);
      const g = this.holdOf[t];
      const hk = (this.holdK[t] += ((g >= 0 && holding ? 1 : 0) - this.holdK[t]) * damp(14, dt));
      const curl = this.curl[t];
      const phase = this.walkPhase + (t % 2) * Math.PI + t * 0.35;
      const swingA = Math.cos(phase) * 0.2 * moving;
      const liftA = Math.max(0, Math.sin(phase)) * 0.16 * moving;
      const tipLift = 0.6 + 0.4 * Math.sin(time * 0.8 + t * 2.1);

      // segment length: arms shorten to hold, everything retracts into the puddle
      let seg = SEG0;
      let grip = null, axis = null, chord = 0;
      if (g >= 0 && hk > 0.01) {
        grip = this.gripW[g];
        axis = this.gripAxisW[g];
        chord = rootW.distanceTo(grip);
        const want = clamp((chord * 1.1) / (NM1 * COIL_FROM), 0.058, 0.14);
        seg += (want - SEG0) * hk;
        // frame around the grip axis for the coil
        _e1.subVectors(rootW, grip);
        _e1.addScaledVector(axis, -_e1.dot(axis));
        if (_e1.lengthSq() < 1e-6) _e1.copy(upS);
        _e1.normalize();
        _e2.crossVectors(axis, _e1);
      }
      seg *= 1 - kc * 0.9;
      this.segLen[t] += (seg - this.segLen[t]) * (this.tentInit ? damp(20, dt) : 1);
      this.thick[t] = Math.sqrt(SEG0 / Math.max(0.04, this.segLen[t] / (1 - kc * 0.9 + 1e-3))) * Math.max(0, 1 - kc * 1.6);

      // free pose: walk the curve one segment at a time so that the targets always have the length of the
      // tentacle (targets closer together than a segment make the chain buckle into a zigzag)
      const segNow = this.segLen[t];
      let y = ROOT_Y; // body-local height of the running point
      _d.copy(rootW);
      for (let i = 1; i < N_PTS; i++) {
        const f = i / NM1;
        const o = (t * N_PTS + i) * 3;
        let lambda;
        if (kc > 0.02 && this.swimming) {
          // dive: everything is sucked under the puddle
          _b.copy(center).addScaledVector(upS, gy + 0.05).addScaledVector(out, 0.1 * f);
          lambda = 45;
        } else {
          let sinP, yaw;
          if (grounded) {
            const floor = gy + 0.03 + (TENT_R0 * (1 - TENT_TAPER * f) + 0.008);
            sinP = clamp((y - floor) / (segNow * 1.6), -0.3, 0.84);
            if (f < 0.22) sinP = Math.min(sinP, 0.25 + f * 2.6); // leave the body sideways, then droop
            if (f > 0.76) { const u = (f - 0.76) / 0.24; sinP -= u * u * 0.75 * tipLift; } // tips curl up
            sinP -= liftA * 2.4 * Math.sin(f * Math.PI);
            yaw = curl * (0.1 + 1.25 * f * f) + Math.sin(time * 1.3 + t * 1.7 + f * 2.5) * 0.22 * f;
            lambda = 24 * Math.pow(1 - f, 1.3) + 6;
          } else {
            // airborne: parachute, tips flare out and trail behind the motion
            sinP = 0.9 - 1.05 * f;
            yaw = curl * 0.7 * f * f + Math.sin(time * 2.1 + t * 1.7 + f * 3) * 0.3 * f;
            lambda = 18 * Math.pow(1 - f, 1.3) + 4;
          }
          // Lift a mirrored pair into a wave, curling the tips back inwards.
          if ((t===2||t===5) && hk<.01) {
            const bend=Math.max(0,(f-.58)/.42);
            sinP=-.76+.18*Math.cos(f*8+time*2)+bend*bend*2;
            yaw=(t===2?1:-1)*(-.49+3.45*bend*bend);
          } else if(grounded && hk<.01 && (t===1||t===6)){
            sinP-=.63*Math.sin(Math.PI*f);
            yaw+=Math.sign(curl)*1.5*f*f*f;
          }
          sinP = clamp(sinP, -0.95, 0.95);
          const cosP = Math.sqrt(1 - sinP * sinP);
          const cy = Math.cos(yaw) * cosP, sy = Math.sin(yaw) * cosP;
          _c.set(
            out.x * cy + side.x * sy - upS.x * sinP,
            out.y * cy + side.y * sy - upS.y * sinP,
            out.z * cy + side.z * sy - upS.z * sinP
          );
          if (grounded) _c.addScaledVector(mv, swingA * 1.7 * f);
          else _c.addScaledVector(vel, -trail * 4 * f);
          _c.normalize();
          _d.addScaledVector(_c, segNow);
          y += _c.dot(upS) * segNow;
          _b.copy(_d);
        }
        if (grip && hk > 0.01) {
          if (f <= COIL_FROM) {
            const u = f / COIL_FROM;
            const bow = Math.sin(u * Math.PI) * (0.05 + chord * 0.08);
            _c.copy(rootW).lerp(grip, u).addScaledVector(out, bow * 0.5).addScaledVector(upS, -bow);
          } else {
            const u = (f - COIL_FROM) / (1 - COIL_FROM);
            const th = u * TWO_PI * 1.15;
            const rho = 0.062 - u * 0.02;
            _c.copy(grip)
              .addScaledVector(_e1, Math.cos(th) * rho)
              .addScaledVector(_e2, Math.sin(th) * rho)
              .addScaledVector(axis, (u - 0.5) * 0.07);
          }
          _b.lerp(_c, hk);
          lambda += (70 - lambda) * hk;
        }
        T[o] = _b.x; T[o + 1] = _b.y; T[o + 2] = _b.z;
        A[t * N_PTS + i] = 1 - Math.exp(-lambda * h);
      }

      // ground under this tentacle (one terrain sample per tentacle per frame)
      if (gp) {
        const P = this.pts[t];
        _c.subVectors(this.tentInit ? P[N_PTS - 3] : rootW, gp.center).normalize();
        this.groundR[t] = gp.surfaceRadius(_c);
      }
    }

    // ---- first frame (or coming out of the puddle): start from the targets / from the puddle centre
    if (!this.tentInit) {
      const fromPuddle = kc > 0.5;
      for (let t = 0; t < N_TENT; t++) {
        const P = this.pts[t], Q = this.prev[t];
        for (let i = 0; i < N_PTS; i++) {
          if (i === 0) P[i].copy(this.rootW[t]);
          else if (fromPuddle) P[i].copy(center).addScaledVector(upS, gy + 0.05);
          else { const o = (t * N_PTS + i) * 3; P[i].set(T[o], T[o + 1], T[o + 2]); }
          Q[i].copy(P[i]);
        }
      }
      this.tentInit = true;
    }

    // ---- verlet
    const drag = Math.exp(-4.5 * h);
    const gx = -upS.x * 3.5 * h * h, gyv = -upS.y * 3.5 * h * h, gz = -upS.z * 3.5 * h * h;
    const planeD = gy + 0.03;
    for (let s = 0; s < sub; s++) {
      for (let t = 0; t < N_TENT; t++) {
        const P = this.pts[t], Q = this.prev[t];
        const seg = this.segLen[t];
        P[0].copy(this.rootW[t]);
        Q[0].copy(P[0]);
        for (let i = 1; i < N_PTS; i++) {
          const p = P[i], q = Q[i];
          const vx = (p.x - q.x) * drag, vy = (p.y - q.y) * drag, vz = (p.z - q.z) * drag;
          q.copy(p);
          const o = (t * N_PTS + i) * 3;
          const al = A[t * N_PTS + i];
          p.x += vx + gx; p.y += vy + gyv; p.z += vz + gz;
          p.x += (T[o] - p.x) * al; p.y += (T[o + 1] - p.y) * al; p.z += (T[o + 2] - p.z) * al;
        }
        for (let it = 0; it < 2; it++) {
          for (let i = 1; i < N_PTS; i++) {
            const a = P[i - 1], b = P[i];
            const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
            const diff = (d - seg) / d;
            if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff; }
            else {
              const hf = diff * 0.5;
              a.x += dx * hf; a.y += dy * hf; a.z += dz * hf;
              b.x -= dx * hf; b.y -= dy * hf; b.z -= dz * hf;
            }
          }
        }
        if (this.holdK[t] > 0.5) continue; // arms holding a weapon stay off the floor anyway
        if (gp) {
          const R = this.groundR[t] + 0.03;
          const cx = gp.center.x, cy = gp.center.y, cz = gp.center.z;
          for (let i = 2; i < N_PTS; i++) {
            const p = P[i];
            const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < R * R) {
              const k = R / (Math.sqrt(d2) || 1);
              p.x = cx + dx * k; p.y = cy + dy * k; p.z = cz + dz * k;
            }
          }
        } else if (grounded) {
          for (let i = 2; i < N_PTS; i++) {
            const p = P[i];
            const d = (p.x - center.x) * upS.x + (p.y - center.y) * upS.y + (p.z - center.z) * upS.z;
            if (d < planeD) p.addScaledVector(upS, planeD - d);
          }
        }
      }
    }
  }

  _writeTentacleMesh(kc) {
    const pos = this.tentGeo.attributes.position.array;
    const nor = this.tentGeo.attributes.normal.array;
    const c = this.root.position;
    const NM1 = N_PTS - 1;
    for (let t = 0; t < N_TENT; t++) {
      const P = this.pts[t];
      const thick = this.thick[t];
      _n.copy(this.sideW[t]); // reference normal: suckers (v ≈ 0.25) end up facing the ground
      for (let i = 0; i < N_PTS; i++) {
        if (i === 0) _tan.subVectors(P[1], P[0]);
        else if (i === NM1) _tan.subVectors(P[i], P[i - 1]);
        else _tan.subVectors(P[i + 1], P[i - 1]);
        const tl = _tan.length();
        if (tl > 1e-6) _tan.multiplyScalar(1 / tl); else _tan.copy(this.upS).negate();
        // parallel transport of n along the tentacle
        _n.addScaledVector(_tan, -_n.dot(_tan));
        if (_n.lengthSq() < 1e-8) _n.crossVectors(_tan, this.upS);
        if (_n.lengthSq() < 1e-8) _n.set(1, 0, 0);
        _n.normalize();
        _bn.crossVectors(_tan, _n);
        const f = i / NM1;
        let rad = (TENT_R0 * (1 - TENT_TAPER * f) + 0.008) * thick;
        if (i === 0) rad *= 0.92;
        else if (i === NM1) rad *= 0.35; // rounded tip
        const px = P[i].x - c.x, py = P[i].y - c.y, pz = P[i].z - c.z;
        let vi = ((t * N_PTS + i) * RING) * 3;
        for (let k = 0; k < RING; k++, vi += 3) {
          const cs = RING_COS[k], sn = RING_SIN[k];
          const vx = _n.x * cs + _bn.x * sn, vy = _n.y * cs + _bn.y * sn, vz = _n.z * cs + _bn.z * sn;
          pos[vi] = px + vx * rad;
          pos[vi + 1] = py + vy * rad;
          pos[vi + 2] = pz + vz * rad;
          nor[vi] = vx; nor[vi + 1] = vy; nor[vi + 2] = vz;
        }
      }
    }
    this.tentGeo.attributes.position.needsUpdate = true;
    this.tentGeo.attributes.normal.needsUpdate = true;
  }

  /* ------------------------------------------------------------ swim form */

  _spawnWake(s0, s1, back = 0) {
    const w = this.wake[this.wakeNext];
    this.wakeNext = (this.wakeNext + 1) % N_WAKE;
    w.t = 0;
    w.s0 = s0;
    w.s1 = s1;
    w.pos.copy(this.root.position).addScaledVector(this.upS, this.groundY + 0.07).addScaledVector(this.moveDir, -back);
    w.mesh.quaternion.copy(this.body.quaternion);
    w.mesh.visible = true;
  }

  _updatePuddle(dt, kc, speed, tanSpeed, mvF, mvR, gp, pitch, blink) {
    const u = this.puddleMat.userData.u;
    const show = kc > 0.03;
    this.puddle.visible = show;
    if (show) {
      const open = Math.max(0.05, this.swimK);
      this.puddle.position.y = this.groundY + 0.012;
      u.uTime.value = this.time;
      u.uOpen.value = open;
      const sk = clamp((Math.min(speed, tanSpeed + 1) - 2) / 12, 0, 1) * kc;
      u.uSpeedK.value += (sk - u.uSpeedK.value) * damp(8, dt);
      u.uDir.value.set(mvR, -mvF);
      u.uCurv.value = gp ? 1 / Math.max(3, gp.r || 8) : 0;
      // eyes pop out last, ride the nose of the puddle and bob on the ripples
      const ek = clamp((this.swimK - 0.45) / 0.55, 0, 1.25);
      const lidRot = LID_OPEN - blink * 1.95;
      for (const se of this.swimEyes) {
        const bobY = Math.sin(this.time * 6.3 + se.side * 1.1) * 0.008;
        se.stalk.position.y = 0.06 * (ek - 1) + bobY;
        se.stalk.position.x = se.side * 0.15 * Math.min(1, open);
        se.stalk.scale.set(ek, Math.max(0.001, ek * (1 + (ek - 1) * 0.6)), ek);
        se.stalk.visible = ek > 0.02;
        se.eye.group.rotation.x = 0.3 + pitch * 0.5;
        se.eye.lid.rotation.x = lidRot;
      }
      // wake: ripples left behind while moving
      if (this.swimming && speed > 2 && tanSpeed > 1.2) {
        this.wakeCd -= tanSpeed * dt;
        if (this.wakeCd <= 0) {
          this.wakeCd = WAKE_STEP;
          this._spawnWake(0.34, 0.8, 0.3);
        }
      }
    }
    // age the ripples (they stay where they were dropped)
    const root = this.root.position;
    for (const w of this.wake) {
      if (w.t < 0) continue;
      w.t += dt;
      const k = w.t / WAKE_LIFE;
      if (k >= 1) { w.t = -1; w.mesh.visible = false; continue; }
      const s = w.s0 + (w.s1 - w.s0) * (1 - (1 - k) * (1 - k));
      w.mesh.position.subVectors(w.pos, root);
      w.mesh.scale.set(s, s * s, s);
      w.mesh.material.opacity = 0.7 * Math.pow(1 - k, 1.5);
    }
  }

  dispose() {
    this.removeGear();
    this.avatar?.dispose();
    this.root.parent?.remove(this.root);
    this.contact.geometry.dispose();this.contact.material.dispose();
    this.teamRing.geometry.dispose();this.teamRing.material.dispose();
    this.tentGeo.dispose();
    this.skinMat.dispose();
    this.tentMat.dispose();
    this.puddleMat.dispose();
    this.blobMat.dispose();
    for (const w of this.wake) w.mesh.material.dispose();
    for (const w of this.weapons) {
      if(w.userData.marine)w.userData.ink.geometry.dispose();else w.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const m of w.userData.inkMats || []) m.dispose();
      for (const m of w.userData.glowMats || []) m.dispose();
      for (const m of w.userData.ownMats || []) m.dispose();
    }
    if (this.tag) {
      this.tagTex.dispose();
      this.tag.material.dispose();
    }
  }
}

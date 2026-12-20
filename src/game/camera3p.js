import * as THREE from 'three';
import { TUNE } from '../config.js';
import { clamp, damp, makeTangent, transportVector } from '../util/math.js';

const _v = new THREE.Vector3();
const _u = new THREE.Vector3();
const _r = new THREE.Vector3();
const _p = new THREE.Vector3();
const _look = new THREE.Vector3();

/**
 * Over-the-shoulder camera that keeps "up" glued to the octopus' gravity.
 * The view frame (up, fwd, pitch) is parallel-transported when gravity changes so the
 * camera never spins when you walk around a planet or jump to another one.
 */
export class Camera3P {
  constructor(camera) {
    this.camera = camera;
    this.up = new THREE.Vector3(0, 1, 0);
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.pitch = -0.12;
    this.dist = TUNE.camDistance;
    this.distS = TUNE.camDistance;
    this.pivot = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.shake = 0;
    this.time = 0;
    this.lookDir = new THREE.Vector3(0, 0, -1);
  }

  reset(up, fwd, pivot) {
    this.up.copy(up);
    this.fwd.copy(fwd);
    makeTangent(this.fwd, this.up);
    this.pitch = -0.12;
    this.pivot.copy(pivot);
    this._computeLook();
    this.pos.copy(pivot).addScaledVector(this.lookDir, -this.dist);
  }

  /** Mouse/stick look + follow the body's gravity up. */
  applyLook(dx, dy, sensitivity, invertY, bodyUp, dt) {
    const sens = sensitivity * 0.0022;
    const newUp = _u.copy(this.up).lerp(bodyUp, damp(TUNE.camUpLambda, dt)).normalize();
    transportVector(this.fwd, this.up, newUp);
    this.up.copy(newUp);
    if (dx) this.fwd.applyAxisAngle(this.up, -dx * sens);
    makeTangent(this.fwd, this.up);
    this.pitch = clamp(this.pitch - dy * sens * (invertY ? -1 : 1), -1.25, 1.2);
    this._computeLook();
  }

  _computeLook() {
    this.lookDir.copy(this.fwd).multiplyScalar(Math.cos(this.pitch)).addScaledVector(this.up, Math.sin(this.pitch)).normalize();
  }

  get right() {
    return _r.crossVectors(this.fwd, this.up).normalize();
  }

  /**
   * Place the camera.
   * @param target interpolated body position
   * @param opts { swimming, charging, arena }
   */
  update(dt, target, arena, opts = {}) {
    this.time += dt;
    const cam = this.camera;
    const wantDist = opts.swimming ? TUNE.camDistance * 1.15 : opts.charging ? TUNE.camDistance * 0.8 : TUNE.camDistance;
    this.distS += (wantDist - this.distS) * damp(6, dt);
    const height = opts.swimming ? TUNE.camHeight * 0.75 : TUNE.camHeight;
    // pivot follows the body with a little lag (looks smooth, keeps aim exact)
    _p.copy(target).addScaledVector(this.up, height);
    this.pivot.lerp(_p, damp(22, dt));
    const right = this.right;
    const shoulder = TUNE.camShoulder;
    // desired camera position: behind along the look direction, offset to the right shoulder
    const desired = _v.copy(this.pivot).addScaledVector(this.lookDir, -this.distS).addScaledVector(right, shoulder);
    // keep the camera out of planets and rocks
    const from = this.pivot;
    _u.subVectors(desired, from);
    const len = _u.length();
    _u.multiplyScalar(1 / len);
    const hit = arena.raycast(from, _u, len + 0.35);
    let d = len;
    if (hit) d = Math.max(0.6, hit.t - 0.35);
    this.dist = d;
    this.pos.copy(from).addScaledVector(_u, d);
    // shake
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const s = this.shake * this.shake;
    cam.position.copy(this.pos);
    if (s > 1e-4) {
      const t = this.time * 38;
      cam.position.addScaledVector(right, (Math.sin(t * 1.1) + Math.sin(t * 2.3) * 0.5) * 0.18 * s);
      cam.position.addScaledVector(this.up, (Math.cos(t * 1.3) + Math.sin(t * 1.7) * 0.5) * 0.18 * s);
    }
    cam.up.copy(this.up);
    _look.copy(cam.position).addScaledVector(this.lookDir, 10);
    cam.lookAt(_look);
  }

  addShake(k) {
    this.shake = Math.min(1, this.shake + k);
  }

  /** Aim ray: from the camera through the crosshair. */
  aimRay(outOrigin, outDir) {
    outOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(outDir);
  }
}

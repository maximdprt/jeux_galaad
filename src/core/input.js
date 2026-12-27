/**
 * Keyboard + mouse (pointer lock, with a drag fallback) + gamepad + touch.
 * Physical key codes (e.code), so ZQSD on AZERTY and WASD on QWERTY both work.
 * Surf, nuage d'encre, saut, technique et signal se remappent (`setKeys`).
 */
export const DEFAULT_KEYS = { surf: 'ShiftLeft', encre: 'KeyC', jump: 'Space', tech: 'KeyE', atout: 'KeyF', ping: 'KeyV' };
/** Touches qu'on ne peut pas prendre : déplacement, scores, pause. */
export const RESERVED_KEYS = ['KeyQ', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Escape', 'KeyP', 'MetaLeft', 'MetaRight'];
/** Réglage lu : six touches distinctes et permises, sinon celles d'origine. */
export function cleanKeys(k) {
  const out = { ...DEFAULT_KEYS };
  if (k?.dive && !k.encre) k = { ...k, encre: k.dive }; // touche réglée du temps de la plongée
  for (const n of Object.keys(out)) if (typeof k?.[n] === 'string' && /^[A-Za-z0-9]{1,24}$/.test(k[n]) && !RESERVED_KEYS.includes(k[n])) out[n] = k[n];
  return new Set(Object.values(out)).size === Object.keys(DEFAULT_KEYS).length ? out : { ...DEFAULT_KEYS };
}
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.map = { ...DEFAULT_KEYS };
    this.keys = new Set();
    this.pressed = new Set(); // edges since last frame
    this.mouseButtons = new Set();
    this.mousePressed = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.lockFailed = false;
    this.brut = false; this.saute = false; this.dernier = 0;
    this.dragLook = false;
    this.enabled = true;
    this.lastDevice = 'kbm';
    this.touch = { active: false, moveId: null, lookId: null, mx: 0, my: 0, ox: 0, oy: 0, lx: 0, ly: 0, buttons: new Set(), pressed: new Set() };
    this.gpPrev = [];
    this.onPauseRequest = null;
    this.onTouchActive = null;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && this.enabled) e.preventDefault();
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.lastDevice = 'kbm';
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseButtons.clear(); });

    canvas.addEventListener('mousedown', (e) => {
      this.mouseButtons.add(e.button);
      this.mousePressed.add(e.button);
      this.lastDevice = 'kbm';
      if (this.lockFailed) this.dragLook = true;
    });
    addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
      this.dragLook = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked && !this.dragLook) return;
      if (this.saute) { this.saute = false; return; } // le premier mouvement après la capture contient le trajet du curseur
      const x = e.movementX || 0, y = e.movementY || 0;
      // sans mouvement brut, certains navigateurs recentrent le curseur et envoient d'un coup une demi-fenêtre : jamais une main
      if (!this.brut && (Math.abs(x) > innerWidth * .4 || Math.abs(y) > innerHeight * .4) && Math.hypot(x, y) > 12 * (this.dernier + 8)) return;
      this.dernier = Math.hypot(x, y);
      this.lookDX += x;
      this.lookDY += y;
    });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.saute = this.locked; this.dernier = 0;
      if (this.locked) this.lockFailed = false; else this.lookDX = this.lookDY = 0;
      if (!this.locked && this.onPauseRequest && this.wantLock) this.onPauseRequest();
    });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });
    this._setupTouch();
  }

  /** Call from a click handler. */
  requestLock() {
    this.wantLock = true;
    if (this.locked) return;
    // mouvement brut d'abord : sans l'accélération du système, un geste rapide et un geste lent tournent pareil
    const demande = (brut) => {
      try {
        const p = this.canvas.requestPointerLock?.(brut ? { unadjustedMovement: true } : undefined);
        this.brut = brut && !!p?.then;
        p?.catch?.((e) => {
          if (brut && e?.name === 'NotSupportedError') demande(false);
          else if (!this.locked) this.lockFailed = true;
        });
      } catch { if (brut) demande(false); else this.lockFailed = true; }
    };
    demande(true);
  }

  releaseLock() {
    this.wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  setKeys(keys) { this.map = cleanKeys(keys); }

  get isTouch() {
    return this.touch.active;
  }

  _setupTouch() {
    const t = this.touch;
    const el = this.canvas;
    const opts = { passive: false };
    // Any finger, anywhere (menus too), turns touch mode on: the match HUD needs it before the canvas is touched.
    const activate = () => {
      if (t.active) return;
      t.active = true;
      document.body.classList.add('touch');
      this.onTouchActive?.();
    };
    addEventListener('touchstart', activate, { capture: true, passive: true });
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') activate(); }, { capture: true, passive: true });
    el.addEventListener('touchstart', (e) => {
      activate();
      this.lastDevice = 'touch';
      for (const tc of e.changedTouches) {
        if (tc.clientX < innerWidth * 0.45 && t.moveId === null) {
          t.moveId = tc.identifier; t.ox = tc.clientX; t.oy = tc.clientY; t.mx = 0; t.my = 0;
        } else if (t.lookId === null) {
          t.lookId = tc.identifier; t.lx = tc.clientX; t.ly = tc.clientY;
        }
      }
      e.preventDefault();
    }, opts);
    el.addEventListener('touchmove', (e) => {
      for (const tc of e.changedTouches) {
        if (tc.identifier === t.moveId) {
          t.mx = Math.max(-1, Math.min(1, (tc.clientX - t.ox) / 55));
          t.my = Math.max(-1, Math.min(1, (tc.clientY - t.oy) / 55));
        } else if (tc.identifier === t.lookId) {
          this.lookDX += (tc.clientX - t.lx) * 1.6;
          this.lookDY += (tc.clientY - t.ly) * 1.6;
          t.lx = tc.clientX; t.ly = tc.clientY;
        }
      }
      e.preventDefault();
    }, opts);
    const end = (e) => {
      for (const tc of e.changedTouches) {
        if (tc.identifier === t.moveId) { t.moveId = null; t.mx = 0; t.my = 0; }
        if (tc.identifier === t.lookId) t.lookId = null;
      }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  /** Touch buttons from the HUD call these. */
  touchButton(name, down) {
    const t = this.touch;
    // le surf se verrouille d'un appui : le pouce reste libre pour viser
    if (name === 'surf') {
      if (!down) return;
      const on = !t.buttons.has(name);
      t.buttons.delete('surf');
      if (on) t.buttons.add(name);
      return;
    }
    if (down) { t.buttons.add(name); t.pressed.add(name); } else t.buttons.delete(name);
  }

  _gamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (gp && gp.connected) return gp;
    }
    return null;
  }

  /**
   * Snapshot of this frame's intent. Clears edge-triggered state.
   */
  read(dt) {
    const k = this.keys;
    const kd = (...codes) => codes.some((c) => k.has(c));
    const kp = (...codes) => codes.some((c) => this.pressed.has(c));
    let mx = (kd('KeyD', 'ArrowRight') ? 1 : 0) - (kd('KeyA', 'ArrowLeft') ? 1 : 0);
    let my = (kd('KeyW', 'ArrowUp') ? 1 : 0) - (kd('KeyS', 'ArrowDown') ? 1 : 0);
    let lookX = this.lookDX, lookY = this.lookDY;
    let fireHeld = this.mouseButtons.has(0) && (this.locked || this.lockFailed);
    let firePressed = this.mousePressed.has(0) && (this.locked || this.lockFailed);
    // Clic droit : balancier. Avec une arme à lunette (`scoped`, écrit par game.js), il sert à viser ;
    // le balancier reste alors sur A et sur le bouton latéral de la souris, qui marchent avec toutes les armes.
    let aimHeld = this.scoped && this.mouseButtons.has(2);
    let grappleHeld = (!this.scoped && this.mouseButtons.has(2)) || kd('KeyQ') || this.mouseButtons.has(3);
    let grapplePressed = (!this.scoped && this.mousePressed.has(2)) || kp('KeyQ') || this.mousePressed.has(3);
    const K = this.map;
    // front montant : une pression, une technique
    let techPressed = kp(K.tech);
    let techHeld = kd(K.tech);
    let atoutPressed = kp(K.atout), atoutHeld = kd(K.atout);
    let surfHeld = kd(K.surf) || (K.surf === 'ShiftLeft' && kd('ShiftRight'));
    let encrePressed = kp(K.encre);
    let jumpHeld = kd(K.jump);
    let jumpPressed = kp(K.jump);
    let scoreHeld = kd('Tab');
    let pausePressed = kp('Escape', 'KeyP');

    // gamepad (standard mapping): RT tir, LT balancier, A saut, LB surf, B nuage d'encre, X technique, RB capacité d'arme
    const gp = this._gamepad();
    if (gp) {
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const ax = gp.axes;
      const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
      const prev = this.gpPrev;
      const bp = (i) => b(i) && !prev[i];
      const lx = dz(ax[0] || 0), ly = dz(ax[1] || 0), rx = dz(ax[2] || 0), ry = dz(ax[3] || 0);
      if (lx || ly || rx || ry || gp.buttons.some((x) => x.pressed)) this.lastDevice = 'pad';
      if (Math.abs(lx) > Math.abs(mx)) mx = lx;
      if (Math.abs(ly) > Math.abs(my)) my = -ly;
      lookX += rx * Math.abs(rx) * 1100 * dt;
      lookY += ry * Math.abs(ry) * 800 * dt;
      fireHeld ||= b(7);
      firePressed ||= bp(7);
      surfHeld ||= b(4);
      encrePressed ||= bp(1);
      if (this.scoped) aimHeld ||= b(6); else { grappleHeld ||= b(6); grapplePressed ||= bp(6); }
      grappleHeld ||= b(3);
      grapplePressed ||= bp(3);
      techHeld ||= b(2);
      techPressed ||= bp(2);
      atoutHeld ||= b(5);
      atoutPressed ||= bp(5);
      jumpHeld ||= b(0);
      jumpPressed ||= bp(0);
      scoreHeld ||= b(8);
      pausePressed ||= bp(9);
      this.gpPrev = gp.buttons.map((x) => x.pressed);
    }

    // touch
    const t = this.touch;
    if (t.active) {
      if (t.moveId !== null) { mx = t.mx; my = -t.my; }
      const tb = (n) => t.buttons.has(n);
      const tp = (n) => t.pressed.has(n);
      fireHeld ||= tb('fire');
      firePressed ||= tp('fire');
      techHeld ||= tb('tech');
      atoutHeld ||= tb('atout');
      atoutPressed ||= tp('atout');
      surfHeld ||= tb('surf');
      encrePressed ||= tp('encre');
      grappleHeld ||= tb('grapple');
      grapplePressed ||= tp('grapple');
      jumpHeld ||= tb('jump');
      jumpPressed ||= tp('jump');
      techPressed ||= tp('tech');
      t.pressed.clear();
    }

    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const out = {
      moveX: mx, moveY: my,
      lookX, lookY,
      fireHeld, firePressed,
      grappleHeld, grapplePressed, aimHeld,
      jumpHeld, jumpPressed,
      techPressed, techHeld, atoutPressed, atoutHeld,
      surfHeld, encrePressed,
      scoreHeld, pausePressed, pingPressed:kp(K.ping),
    };
    this.pressed.clear();
    this.mousePressed.clear();
    this.lookDX = 0;
    this.lookDY = 0;
    this.wheel = 0;
    return out;
  }
}

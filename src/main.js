import {prepareFloors} from './world/courtPaint.js';
import {loadFleet} from './game/fleet.js';
import fontUrl from '@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2?url';
import { Game } from './game.js';

async function loadFont() {
  try {
    const face = new FontFace('Fredoka', `url(${fontUrl}) format('woff2')`, { weight: '300 700', display: 'swap' });
    await face.load();
    document.fonts.add(face);
  } catch {
    /* the UI falls back to a rounded system font */
  }
}

function fatal(err) {
  const boot = document.getElementById('boot');
  if (!boot) return;
  boot.classList.remove('gone');
  const msg = String(err && err.message ? err.message : err);
  boot.querySelector('span').textContent = /webgl/i.test(msg)
    ? 'Ton navigateur ne peut pas afficher la 3D (WebGL indisponible).'
    : 'Oups, les abysses ont eu un souci au chargement. Recharge la page.';
  console.error(err);
}

(async () => {

  try {
    await Promise.all([loadFleet(),prepareFloors(),Promise.race([loadFont(),new Promise(r=>setTimeout(r,1500))])]);
    const game = new Game(document.getElementById('app'));
    await game.init();
    document.getElementById('boot')?.classList.add('gone');
  } catch (e) {
    fatal(e);
  }
})();

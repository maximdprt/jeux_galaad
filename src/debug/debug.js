import GUI from 'lil-gui';
import { TUNE, FLAGS } from '../config.js';

/** Live tuning panel (only with ?debug in the URL). Toggle with the ² / ` key. */
export function setupDebug(game) {
  const gui = new GUI({ title: 'GRAVIPOULPE · debug', width: 300 });
  gui.domElement.style.zIndex = 100;
  gui.domElement.style.pointerEvents = 'auto';

  const mv = gui.addFolder('Mouvement');
  mv.add(TUNE, 'runSpeed', 4, 20, 0.5);
  mv.add(TUNE, 'groundAccel', 10, 150, 1);
  mv.add(TUNE, 'airAccel', 0, 60, 1);
  mv.add(TUNE, 'jumpSpeed', 4, 20, 0.5);
  mv.add(TUNE, 'jumpCut', 0, 1, 0.05);
  mv.add(TUNE, 'defaultGravity', 5, 60, 1).name('gravité (nouvelles cartes)');
  mv.add(TUNE, 'maxFallSpeed', 10, 80, 1);
  const ink = gui.addFolder('Encre & grappin');
  ink.add(TUNE, 'inkImpulse', 5, 40, 0.5);
  ink.add(TUNE, 'inkCost', 0.1, 1, 0.01);
  ink.add(TUNE, 'inkRechargeGround', 0, 2, 0.05);
  ink.add(TUNE, 'grappleRange', 10, 80, 1);
  ink.add(TUNE, 'grapplePull', 5, 100, 1);
  ink.add(TUNE, 'grappleMaxSpeed', 5, 60, 1);
  const cam = gui.addFolder('Caméra');
  cam.add(TUNE, 'eyeHeight', 0, 1.5, 0.01);
  cam.add(TUNE, 'camUpLambda', 0.5, 20, 0.5);
  const life = gui.addFolder('Vie & match');
  life.add(TUNE, 'regenDelay', 0, 20, 0.5);
  life.add(TUNE, 'regenRate', 0, 40, 1);
  life.add(TUNE, 'respawnTime', 0.5, 10, 0.5);
  life.add(TUNE, 'matchTime', 30, 900, 10);
  const fl = gui.addFolder('Triche & affichage');
  fl.add(FLAGS, 'invincible');
  fl.add(FLAGS, 'freezeBots').name('bots figés');
  fl.add(FLAGS, 'showFps').name('FPS');
  fl.add(TUNE, 'timeScale', 0.05, 2, 0.05).name('ralenti');
  const actions = {
    copier() {
      const txt = JSON.stringify(TUNE, null, 2);
      try { navigator.clipboard.writeText(txt); } catch { /* clipboard may be blocked */ }
      console.log('TUNE =', txt);
    },
    tuerBots() {
      for (const c of game.combatants) if (c.isBot && c.alive) game._kill(c, game.local?.id || null, 0);
    },
    plusUnKill() { if (game.local) game._creditKill(game.local); },
    finir() { game._finish(game.local?.id || null); },
  };
  gui.add(actions, 'copier').name('Copier les valeurs');
  gui.add(actions, 'tuerBots').name('Éliminer les bots');
  gui.add(actions, 'plusUnKill').name('+1 élimination');
  gui.add(actions, 'finir').name('Finir le match');
  gui.close();
  addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') gui._hidden ? gui.show() : gui.hide();
  });
  return gui;
}

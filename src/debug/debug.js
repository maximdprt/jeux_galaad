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
  const ink = gui.addFolder('Encre, nage & grappin');
  ink.add(TUNE, 'swimSpeed', 6, 30, 0.5);
  ink.add(TUNE, 'inkLaunchMul', 1, 2.5, 0.05);
  ink.add(TUNE, 'inkRefillSwim', 0, 2, 0.02);
  ink.add(TUNE, 'inkRefillIdle', 0, 1, 0.01);
  ink.add(TUNE, 'enemyInkDps', 0, 40, 1);
  ink.add(TUNE, 'specialPerArea', 0, 0.1, 0.001);
  ink.add(TUNE, 'grappleRange', 10, 80, 1);
  ink.add(TUNE, 'grapplePull', 5, 100, 1);
  ink.add(TUNE, 'grappleMaxSpeed', 5, 60, 1);
  const cam = gui.addFolder('Caméra');
  cam.add(TUNE, 'camDistance', 2, 10, 0.1);
  cam.add(TUNE, 'camHeight', 0, 3, 0.05);
  cam.add(TUNE, 'camShoulder', -1.5, 1.5, 0.05);
  cam.add(TUNE, 'camUpLambda', 0.5, 20, 0.5);
  const life = gui.addFolder('Vie & match');
  life.add(TUNE, 'regenDelay', 0, 20, 0.5);
  life.add(TUNE, 'regenRate', 0, 40, 1);
  life.add(TUNE, 'respawnTime', 0.5, 10, 0.5);
  life.add(TUNE, 'matchTime', 30, 600, 10);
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
      for (const c of game.combatants) if (c.isBot && c.alive && c.team !== game.local?.team) game._kill(c, game.local?.id || null, 0);
    },
    special() { if (game.local) game.local.special = 1; },
    finir() { game.timeLeft = 0.01; },
  };
  gui.add(actions, 'copier').name('Copier les valeurs');
  gui.add(actions, 'tuerBots').name('Éliminer les ennemis');
  gui.add(actions, 'special').name('Remplir la super-attaque');
  gui.add(actions, 'finir').name('Finir le match');
  gui.close();
  addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') gui._hidden ? gui.show() : gui.hide();
  });
  return gui;
}

// Mobilité dans le jeu réel : vraies touches, eau laissée par les tirs, plongée, souffle de Tornade, remappage, tactile, pause.
import assert from 'node:assert/strict';
import {jeu} from './jeu.mjs';
const {browser,page,errors}=await jeu();
try{
  const r=await page.evaluate(()=>{
    const g=__game,DT=1/120,o={};__QA__.seed(4);g.startSolo({mapIndex:0,rule:1,weapon:5,hero:0});g.matchState='playing';
    const V=g.local.body.pos.constructor,UP=new V(0,1,0),L=g.local,B=L.body,W=g.arena.wet;
    for(const c of g.combatants)if(c!==L){c.alive=false;c.respawnT=1e9;if(c.model)c.model.root.visible=false}
    const tick=(n=1,inp={},first=true)=>{for(let i=0;i<n;i++){g._simStep(DT,{moveX:0,moveY:0,...inp},first&&i===0);g.time+=DT;if(i%2)g.projectiles.update(DT*2)}};
    const at=(x,y,z,hero=0,v=0)=>{g.settings.techs[hero]=v;L.hero=hero;L.setPilot(hero,v);L.alive=true;L.health=100;L.pressure=1;L.protectT=0;B.placeAt(new V(x,y,z),UP);L.fwd.set(0,0,-1);L.look.set(0,-.12,-1).normalize();tick(20)};
    const line=(t=1)=>{for(let z=34;z>14;z-=.8)W.stamp(t,new V(-3,0,z),UP,1.2)};
    // tirer mouille une piste continue devant soi
    at(-3,.55,33);tick(150,{fireHeld:true});o.track=0;for(let z=32;z>20;z-=.5)o.track+=W.at(-3,.05,z)===1;
    // et un mur
    W.clear();at(25.5,.55,18);L.look.set(0,.25,-1).normalize();tick(90,{fireHeld:true});o.wall=[1,1.6,2.2].map(y=>W.at(25.5,y,15.3));
    // surfer sur son eau recharge plus vite que rester debout
    W.clear();line();at(-3,.55,33,1);L.pressure=.2;L.pressureT=.65;tick(150,{surfHeld:true,moveY:1});o.surfFill=L.pressure;
    at(-3,.55,33,1);L.pressure=.2;L.pressureT=.65;tick(150);o.standFill=L.pressure;
// nuage : invisible au travers pour l'adversaire, pas pour l'équipe ; il disparaît au bout de 4 s
    {const A=g.atouts,e=new V(-3,.85,14),f=new V(-3,.55,32);at(-3,.55,23);tick(1,{encrePressed:true});tick(80);o.encre=[A.nuages.length,A.voile(e,f,2),A.voile(e,f,1),A.voile(new V(8,.85,14),new V(8,.55,32),2),+B.pos.z.toFixed(1)];tick(480);o.dissipe=A.voile(e,f,2);}
    // surf + tir ensemble
    W.clear();line();at(-3,.55,33);tick(50,{moveY:1,surfHeld:true,fireHeld:true});o.surfFire=[B.surf,Math.hypot(B.vel.x,B.vel.z),g.projectiles.list.length];
    // tornade : adversaire repoussé une fois, allié non, aucun dégât
    const foe=g.combatants.find(c=>c.team===2&&c.hero!==2),mate=g.combatants.find(c=>c.team===1&&c!==L);
    at(-3,.55,30,0,1);for(const [c,x] of [[foe,-1],[mate,-5]]){c.alive=true;c.health=100;c.protectT=0;c.brain={think:()=>({moveX:0,moveY:0,look:c.look,fwd:c.fwd}),reset(){},onDamaged(){}};c.body.placeAt(new V(x,.55,30),UP);c.renderPos.copy(c.body.pos)}
    tick(5);const m0=mate.body.pos.x;tick(1,{techPressed:true});tick(30);o.push=[foe.body.pos.x,mate.body.pos.x-m0,foe.health];tick(200);
    // ventouses : le tir décroche d'abord
    at(18,.55,2,4);B.placeAt(new V(18,2.2,2),UP);tick(1,{techPressed:true,techHeld:true});tick(60,{techHeld:true});o.stuck=L.move.id;g.projectiles.clear();tick(2,{techHeld:true,fireHeld:true});o.dropped=[L.move.id,g.projectiles.list.length];
    // élimination en plein geste : tout est remis à plat
    W.clear();line();at(-3,.55,33);tick(20,{surfHeld:true,moveY:1});tick(1,{encrePressed:true});g._kill(L,null,5);L.alive=false;g._spawn(L);o.after=[B.nuage.active,B.radius,B.surf,L.move.id,L.moveCharges];
    // changement d'arène : l'eau repart de zéro
    g.startSolo({mapIndex:1,rule:1,weapon:5,hero:0});o.clean=g.arena.wet.stamps.length+g.arena.waves.length;
    return {...o,errors:g.errors};
  });
  console.log(JSON.stringify(r));
  assert.ok(r.track>=19,'piste continue '+r.track);assert.ok(r.wall.filter(x=>x===1).length>=2,'mur mouillé');
  assert.ok(r.surfFill-r.standFill>.15,'recharge en surf');assert.deepEqual(r.encre.slice(0,4),[1,true,false,false]);assert.ok(r.encre[4]>28.5&&!r.dissipe,'nuage et recul');
  assert.ok(r.surfFire[0]&&r.surfFire[1]>10.5&&r.surfFire[2]>0,'tirer en surf');
  assert.ok(r.push[0]>.4&&Math.abs(r.push[1])<.05&&r.push[2]===100,'tornade '+r.push);
  assert.equal(r.stuck,'ventouses');assert.deepEqual(r.dropped,[null,0]);assert.deepEqual(r.after,[false,.55,false,null,1]);assert.equal(r.clean,0);assert.deepEqual(r.errors,[]);

  // vraies touches : front unique, clic droit seul pour la corde, C et Maj tenus
  const read=()=>page.evaluate(()=>{const {techPressed,techHeld,surfHeld,encrePressed,jumpHeld,grappleHeld}=__game.input.read(1/60);return {techPressed,techHeld,surfHeld,encrePressed,jumpHeld,grappleHeld}});
  await page.evaluate(()=>{__game.input.lockFailed=true});await read();
  await page.keyboard.down('KeyE');assert.deepEqual(await read(),{techPressed:true,techHeld:true,surfHeld:false,encrePressed:false,jumpHeld:false,grappleHeld:false});
  assert.equal((await read()).techPressed,false);await page.keyboard.up('KeyE');
  await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyC');await page.keyboard.down('Space');let k=await read();assert.ok(k.surfHeld&&k.encrePressed&&k.jumpHeld);
  for(const c of ['ShiftLeft','KeyC','Space'])await page.keyboard.up(c);
  await page.mouse.move(320,180);await page.mouse.down({button:'right'});assert.ok((await read()).grappleHeld);await page.mouse.up({button:'right'});
  // remappage depuis l'écran des commandes : C devient X, puis conflit échangé, puis touches d'origine
  await page.evaluate(()=>{__game._enterTitle();__game.ui.showScreen('controls')});
  const set=async(a,key)=>{await page.click(`[data-key="${a}"]`);await page.keyboard.press(key)};
  await set('encre','KeyX');assert.equal(await page.evaluate(()=>__game.settings.keys.encre),'KeyX');
  await set('tech','KeyX');assert.deepEqual(await page.evaluate(()=>[__game.input.map.tech,__game.input.map.encre]),['KeyX','KeyE']);
  await set('encre','KeyW');assert.equal(await page.evaluate(()=>__game.settings.keys.encre),'KeyE','touche réservée');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gravipoulpe.settings.v1')).keys.tech),'KeyX');
  await page.click('.gp-remap button');assert.equal(await page.evaluate(()=>__game.input.map.encre),'KeyC');
  // tactile : le surf se verrouille d'un appui, l'encre part à chaque appui
  assert.deepEqual(await page.evaluate(()=>{const i=__game.input;i.touch.active=true;const t=n=>{i.touchButton(n,true);i.touchButton(n,false);const r=i.read(.016);return [r.surfHeld,r.encrePressed]};const out=[t('surf'),t('encre'),t('encre')];i.touch.active=false;return out}),[[true,false],[true,true],[true,true]]);
  // les anciennes variantes de Shift restent enregistrées à part
  assert.deepEqual(await page.evaluate(()=>[__game.settings.moves.length,__game.settings.techs.length]),[5,5]);
  assert.deepEqual(errors,[]);console.log('Mobilité OK');
}finally{await browser.close()}

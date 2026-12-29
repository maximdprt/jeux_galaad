// Lot A en jeu : un départ par phase, un seul souffle, effets qui se terminent, mort, changement de carte, couleurs des deux équipes.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const p=await b.newPage({viewport:{width:640,height:360}});p.setDefaultTimeout(120000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  const r=await p.evaluate(()=>{
    const g=__game,V=g.camera.position.constructor,up=new V(0,1,0),out={},tick=(n,f)=>{for(let i=0;i<n;i++){g.qaInput=f?.(i)||{};g._frame(g.last+1000/60);}};
    g.post.render=()=>{};
    const pret=(hero,v,mapIndex=0)=>{__QA__.seed(4);g.settings.techs[hero]=v;g.startSolo({mapIndex,rule:1,weapon:5,hero});g.renderer.setAnimationLoop(null);g.matchState='playing';for(const c of g.combatants.slice(1)){c.alive=false;c.respawnT=1e9;}
      const c=g.local;c.body.placeAt(new V(-1,.55,32),up);c.renderPos.copy(c.body.pos);c.protectT=0;g.view.fwd.set(0,0,-1);g.view.pitch=-.15;tick(6);return c;};
    const nappes=()=>g.fx.eau.nappes.mesh.geometry.instanceCount;
    const compte=(c)=>{const l=[];const o=g._moveFx;g._moveFx=function(x,id,k){if(x===c)l.push(id+k);return o.call(this,x,id,k)};return ()=>{g._moveFx=o;return l;};};
    const foe=(x,z)=>{const o=g.combatants.find(a=>a.team!==g.local.team&&a.hero!==2);o.alive=true;o.health=100;o.protectT=0;o.brain.think=()=>({moveX:0,moveY:0,fwd:new V(0,0,1),look:new V(0,0,1)});o.body.placeAt(new V(x,.55,z),up);o.renderPos.copy(o.body.pos);o.pousses=0;const im=o.body.impulse;o.body.impulse=function(v){o.pousses++;return im.call(this,v)};return o;};
    // Tornade et météore : un souffle, pas de dégât, rien au-delà de 3 m
    for(const [id,hero,v] of [['tornade',0,1],['meteore',2,0]]){
      const c=pret(hero,v),fin=compte(c),o=foe(1,32);if(id==='meteore'){c.body.vel.y=16;tick(14);}
      tick(1,()=>({techPressed:true}));tick(12);const pendant=nappes();tick(70);out[id]={coups:fin(),pousses:o.pousses,vie:o.health,pendant:pendant>0,apres:nappes(),suites:g.fx.encre.suites.length};
    }
    // Déferlante : traverse un adversaire sans dégât ni souffle, une seule vague, puis plus rien
    { const c=pret(1,0),fin=compte(c),o=foe(-1,28);tick(1,()=>({techPressed:true}));tick(4);const n=g.arena.waves.length;tick(20);const pendant=nappes();tick(80);out.vague={coups:fin(),n,pousses:o.pousses,vie:o.health,pendant:pendant>0,reste:g.arena.waves.length,apres:nappes()}; }
    // Tunnel : sortie bouchée, on reste à l'entrée et l'ouverture se referme ; puis réussite
    for(const bouche of [true,false]){ const c=pret(1,1);for(const z of [32,31,27,26,25,24])g.arena.wet.stamp(c.team,new V(-1,0,z),up,1.35);tick(2);const fin=compte(c),occ=g.arena.occupied;if(bouche)g.arena.occupied=()=>true;
      const cam=[];tick(1,()=>({techPressed:true}));for(let i=0;i<90;i++){tick(1);if(c.body.mover.active)cam.push(g.camera.position.z);}
      out[bouche?'bouche':'tunnel']={coups:fin(),z:+c.body.pos.z.toFixed(1),charge:c.body.mover.charges,camera:Math.max(...cam)-Math.min(...cam)<.3,apres:nappes()};g.arena.occupied=occ; }
    // Mort pendant la tornade, puis changement de carte pendant une vague
    { const c=pret(0,1);tick(1,()=>({techPressed:true}));tick(3);g._kill(c,null,-1);tick(60);out.mort=[nappes(),g.fx.encre.suites.length]; }
    { pret(1,0);tick(1,()=>({techPressed:true}));tick(8);pret(1,0,1);tick(1);out.carte=[g.arena.waves.length,nappes()]; }
    // L'eau d'une technique prend la couleur de son équipe
    { const c=pret(0,1);tick(1,()=>({techPressed:true}));tick(4);const A=[...g.fx.eau.nappes.buf[2].array.slice(0,3)];const o=foe(4,28);tick(60);o.setPilot?.(0,1);g._moveFx(o,'tornade',0);tick(3);const B=[...g.fx.eau.nappes.buf[2].array.slice(0,3)];out.couleurs=[A[0]>A[2],B[2]>B[0]]; }
    out.erreurs=g.errors;return out;
  });
  console.log(JSON.stringify(r,null,1));
  assert.deepEqual(r.tornade,{coups:['tornade0'],pousses:1,vie:100,pendant:true,apres:0,suites:0});
  assert.deepEqual(r.meteore,{coups:['meteore0','meteore1'],pousses:1,vie:100,pendant:true,apres:0,suites:0});
  assert.deepEqual(r.vague,{coups:['vague0'],n:1,pousses:0,vie:100,pendant:true,reste:0,apres:0});
  assert.deepEqual(r.bouche,{coups:['tunnel0'],z:32,charge:1,camera:true,apres:0});
  assert.deepEqual(r.tunnel.coups,['tunnel0','tunnel1']);assert.ok(r.tunnel.z<28&&r.tunnel.charge===0&&r.tunnel.camera&&r.tunnel.apres===0);
  assert.deepEqual(r.mort,[0,0]);assert.deepEqual(r.carte,[0,0]);assert.deepEqual(r.couleurs,[true,true]);
  assert.deepEqual(r.erreurs,[]);assert.deepEqual(errors,[]);console.log('techniques OK');
}finally{await b.close()}

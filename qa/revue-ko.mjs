// Revue d'élimination : mourir sous chaque arme, sans aucune erreur ni image figée pendant le film.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const p=await b.newPage({viewport:{width:480,height:270}});p.setDefaultTimeout(200000);
  await p.goto(process.env.URL||new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  const r=await p.evaluate(()=>{
    const g=__game,V=g.camera.position.constructor,up=new V(0,1,0),out={};g.post.render=()=>{};
    for(const arme of [5,0,10,1,2,11,12,13,14,15]){
      __QA__.seed(4);g.startSolo({mapIndex:0,rule:1,weapon:5,hero:0});g.renderer.setAnimationLoop(null);g.matchState='playing';
      const c=g.local;for(const o of g.combatants.slice(1)){o.alive=false;o.respawnT=1e9;}
      const e=g.combatants.find(o=>o.team!==c.team);e.weaponType=arme;e.resetForSpawn();e.alive=true;e.body.placeAt(new V(0,.55,arme===11?26.4:23),up);c.body.placeAt(new V(0,.55,28),up);c.protectT=e.protectT=0;let n=0;
      e.brain.think=()=>{n++;e.pressure=1;return {moveX:0,moveY:0,fwd:new V(0,0,1),look:new V(0,arme===14||arme===13?.05:0,1).normalize(),fireHeld:[2,12,15].includes(arme)?n%60<45:true}};
      let err=[],film=0,mort=-1;
      for(let i=0;i<900&&(mort<0||i<mort+330);i++){g.qaInput={};c.protectT=0;try{g._frame(g.last+1000/60)}catch(x){err.push(x.message+' '+(x.stack||'').split('\n')[1])}if(!c.alive&&mort<0)mort=i;if(g.killcam.actif)film++;}
      out[arme]={mort,film,erreurs:err.length,ex:err[0]};
    }
    return out;});
  for(const [k,v] of Object.entries(r))console.log(k,JSON.stringify(v));
  for(const [k,v] of Object.entries(r)){assert.ok(v.mort>0,'arme '+k+' ne tue pas');assert.ok(v.film>60,'pas de revue '+k);assert.equal(v.erreurs,0,'arme '+k+' '+v.ex);}
  console.log('revue OK');
}finally{await b.close();}

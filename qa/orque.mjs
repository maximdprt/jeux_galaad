// Orque Turbo : elle tire exactement ce qu'elle a chargé, boit plus vite sur son eau, et la réserve paie ailleurs. Sonar : ne révèle qu'à son équipe.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const p=await b.newPage({viewport:{width:640,height:360}});p.setDefaultTimeout(120000);const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  const r=await p.evaluate(()=>{
    const g=__game,V=g.camera.position.constructor,up=new V(0,1,0),out={};g.post.render=()=>{};
    const pas=(n,i={})=>{for(let k=0;k<n;k++){g.qaInput=i;g._frame(g.last+1000/60);}};
    const pret=(arme,eau)=>{__QA__.seed(4);g.startSolo({mapIndex:0,rule:1,weapon:arme,hero:0});g.renderer.setAnimationLoop(null);g.matchState='playing';for(const c of g.combatants.slice(1)){c.alive=false;c.respawnT=1e9;}
      const c=g.local;c.body.placeAt(new V(-1,.55,32),up);c.protectT=0;if(eau)for(let z=30;z<34;z+=.7)for(let x=-3;x<2;x+=.7)g.arena.wet.stamp(c.team,new V(x,0,z),up,1.3);g.view.fwd.set(0,0,-1);g.view.pitch=0;pas(8);return c;};
    let tirs=0;const S=g._shoot;g._shoot=function(...a){tirs++;return S.apply(this,a);};
    for(const [nom,eau,n] of [['plein',1,70],['demi',1,30],['sec',0,30],['long',0,200]]){const c=pret(15,eau);tirs=0;pas(n,{fireHeld:true});const ch=c.charge,pr=c.pressure,av=tirs;pas(1);const prevu=c.rafaleN;pas(230);out[nom]={ch:+ch.toFixed(2),pr:+pr.toFixed(2),pendant:av,prevu,tirs,reste:c.charge};}
    { const c=pret(15,0);tirs=0;pas(1,{atoutPressed:true});pas(230);out.gorgee=tirs; }
    { const c=pret(15,1);pas(40,{fireHeld:true});g._kill(c,null,-1);out.mort=[c.charge,c.rafaleN];pas(5); c.resetForSpawn();out.mort.push(c.charge,c.rafaleN||0);}
    for(const allie of [1,0]){ const c=pret(2,0),e=g.combatants.find(x=>x.team!==1),q=allie?c:e,cible=allie?e:c;e.alive=true;e.protectT=0;e.brain.think=()=>({moveX:0,moveY:0,fwd:new V(0,0,1),look:new V(0,0,1)});e.body.placeAt(new V(0,.55,20),up);pas(2);q.move.dir.set(0,0,-1);g._moveFx(q,'sonar',0);pas(70);out['sonar'+allie]=(cible.repere||0)>g.time; }
    out.err=g.errors;return out;});
  console.log(JSON.stringify(r));
  assert.equal(r.plein.ch,1);assert.equal(r.plein.pr,1);assert.equal(r.plein.pendant,0);
  for(const k of ['plein','demi','sec','long'])assert.ok(r[k].tirs===r[k].prevu&&r[k].reste===0,k);
  assert.equal(r.plein.tirs,45);assert.ok(r.demi.tirs>17&&r.demi.tirs<27&&r.sec.tirs<r.demi.tirs*.6&&r.sec.pr<1&&r.long.tirs===45&&r.long.pr<.55);
  assert.equal(r.gorgee,45);assert.deepEqual(r.mort.slice(2),[0,0]);assert.ok(r.sonar1&&!r.sonar0);assert.deepEqual([r.err,errs],[[],[]]);
  console.log('orque OK');
}finally{await b.close();}

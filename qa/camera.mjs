// La sensibilité ne bouge jamais : même geste de souris → même angle, quels que soient le champ de vision du moment, la vitesse, la cadence d'images.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const p=await b.newPage({viewport:{width:640,height:360}});p.setDefaultTimeout(120000);
  await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  const r=await p.evaluate(()=>{
    const g=__game,V=g.camera.position.constructor,up=new V(0,1,0),out={};g.post.render=()=>{};
    const pret=(arme,s=1)=>{__QA__.seed(4);g.settings.sensitivity=s;g.startSolo({mapIndex:0,rule:1,weapon:arme,hero:0});g.renderer.setAnimationLoop(null);g.matchState='playing';for(const c of g.combatants.slice(1)){c.alive=false;c.respawnT=1e9;}
      const c=g.local;c.body.placeAt(new V(-1,.55,32),up);c.protectT=0;g.view.fwd.set(0,0,-1);g.view.pitch=0;for(let i=0;i<6;i++){g.qaInput={};g._frame(g.last+1000/60);}return c;};
    const cap=()=>Math.atan2(g.view.fwd.x,-g.view.fwd.z);
    // total de 600 points de souris, répartis sur n images
    const geste=(n,hz=60,extra={})=>{const a=cap();let d=0,av=a;for(let i=0;i<n;i++){g.qaInput={lookX:600/n,lookY:0,...(typeof extra==='function'?extra(i):extra)};g._frame(g.last+1000/hz);let k=cap()-av;if(k>Math.PI)k-=2*Math.PI;if(k<-Math.PI)k+=2*Math.PI;d+=k;av=cap();}return +(Math.abs(d)*180/Math.PI).toFixed(3);};
    pret(0);out.lent=geste(120);pret(0);out.rapide=geste(2);pret(0);out.unSeul=geste(1);pret(0);out.a30=geste(20,30);pret(0);out.a144=geste(60,144);
    pret(0);out.ruee=geste(30,60,(i)=>({atoutPressed:i===0,moveY:1}));pret(4);out.course=geste(30,60,{moveY:1,jumpPressed:true});
    pret(1);out.recul=geste(30,60,{fire:true});
    pret(0,2);out.double=geste(20);
    const w=pret(2);const lun=(n)=>{for(let i=0;i<40;i++){g.qaInput={aimHeld:true};g._frame(g.last+1000/60);}return geste(n,60,{aimHeld:true});};out.lunetteLent=lun(100);pret(2);out.lunetteRapide=lun(3);out.vise=!!g.vise;
    return out;});
  console.log(JSON.stringify(r));
  for(const k of ['rapide','unSeul','a30','a144','ruee','course','recul'])assert.ok(Math.abs(r[k]-r.lent)<.35,k+' '+r[k]+' ≠ '+r.lent);
  assert.ok(Math.abs(r.double-2*r.lent)<.5);assert.ok(Math.abs(r.lunetteLent-r.lunetteRapide)<.2);assert.ok(r.vise&&r.lunetteLent<r.lent*.7);
  console.log('camera OK');
}finally{await b.close();}

// Règles des tirs : nombres, alternance, obstacle devant le canon, arche, choc, marteau, perle, bassins bornés.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  const p=await b.newPage({viewport:{width:640,height:360}});p.setDefaultTimeout(120000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  const r=await p.evaluate(()=>{
    const g=__game,W=g.projectiles,V=g.camera.position.constructor,out={};
    __QA__.seed(4);__QA__.start({weapon:0,rule:1,mapIndex:0});g.renderer.setAnimationLoop(null);g.matchState='playing';
    const c=g.local,foes=g.combatants.filter(a=>a.team!==c.team);for(const o of g.combatants)if(o!==c)o.alive=false;
    const eye=new V(-13,.97,43),sight=g.arena.lineOfSight.bind(g.arena),x=v=>new V(v,0,0),real=g.arena.raycast.bind(g.arena);
    const wall=(min,max)=>{ // mur virtuel d'essai, indépendant du décor
      const box={min,max};
      g.arena.lineOfSight=(a,b)=>{const d=b.clone().sub(a),far=d.length(),h=g.arena.raycast(a,d.normalize(),far);return sight(a,b)&&!(h&&h.t<far);};
      g.arena.raycast=(o,d,far=200,anchors)=>{const a=real(o,d,far,anchors);let t0=0,t1=Infinity,ax='x',ok=true;
        for(const k of ['x','y','z']){if(Math.abs(d[k])<1e-9){if(o[k]<box.min[k]||o[k]>box.max[k])ok=false;continue;}
          let u=(box.min[k]-o[k])/d[k],v=(box.max[k]-o[k])/d[k];if(u>v)[u,v]=[v,u];if(u>t0){t0=u;ax=k;}t1=Math.min(t1,v);}
        if(!ok||t0>t1||t0<=0||t0>far||(a&&a.t<t0))return a;
        const n=new V();n[ax]=-Math.sign(d[ax]);return {t:t0,point:o.clone().addScaledVector(d,t0),normal:n,kind:'obstacle'};};};
    const shoot=(w,v,charge=1)=>{W.clear();g.fx.clear();g._launch(c,w,eye,v,charge);return W.list;};
    out.manta=shoot(1,x(38)).length;
    const h=shoot(10,x(72));out.perles=h.map(a=>+a.delay.toFixed(3));
    const sides=[];for(let i=0;i<4;i++){g.viewmodel.alt=!!(i%2);sides.push(Math.sign(shoot(0,x(75))[0].offset.z));}out.cotes=sides;
    // coin de mur que l'œil dépasse (z=43) mais pas le canon, à droite (z+0,2)
    wall(new V(-11,0,43.08),new V(-10.8,3,46));
    const s=shoot(5,x(82))[0];out.bloque=Number.isFinite(s.wallAt);for(let i=0;i<20;i++)W.update(1/120);out.arret=[W.list.length,g.fx.nBursts>0];
    wall(new V(-11,0,43.6),new V(-10.8,3,46));out.libre=!Number.isFinite(shoot(5,x(82))[0].wallAt);
    const [a,z]=foes,put=(o,px,pz,py=.55)=>{o.alive=true;o.health=100;o.protectT=0;o.shockT=0;o.hero=1;o.body.pos.set(px,py,pz);o.renderPos.copy(o.body.pos);};
    const pas=(n)=>{for(let i=0;i<n;i++){W.update(1/120);for(const o of [a,z])g._shock(o,1/120);}};
    // Nautile : douze gouttes liées en un seul trait, de moins en moins rapides, une seule blessure par cible
    const arche=shoot(14,x(1)).slice();out.arche=[arche.length,new Set(arche.map(p=>p.salve)).size,arche[0].vel.length()>arche[8].vel.length()];
    // Méduse : dégâts exacts, une seconde de paralysie, puis un répit pendant lequel elle blesse sans paralyser
    z.alive=false;put(a,-10,43);a.shockSafe=-9;shoot(13,new V(28,-4.6,0));pas(30);const apres=100-a.health,choc=a.shockT>.5;a.shockT=0;shoot(13,new V(28,-4.6,0));pas(30);out.meduse=[apres,choc,100-a.health,a.shockT>0];
    put(a,-9,43);shoot(14,x(19));pas(90);out.trait=100-a.health;
    // Marteau : 1,5 m, une cible, rien à travers un mur ni après un coup dans le vide
    const cogne=()=>{c.swing=null;W.swings.length=0;c.weaponType=11;c.look.set(1,0,0);c.renderPos.set(-13,.55,43);W.launch(c,11,eye,x(1),0);pas(15);const avant=[100-a.health,100-z.health];pas(20);return [...avant,100-a.health,100-z.health].map(n=>Math.round(n*100)/100);};
    put(a,-11.2,43);put(z,-11.3,43.7);out.marteau=cogne();put(a,-9.1,43);z.alive=false;out.loin=cogne().slice(2,3)[0];
    wall(new V(-12.3,0,40),new V(-12.1,3,46));put(a,-11.2,43);out.murMarteau=cogne()[2];g.arena.raycast=real;g.arena.lineOfSight=sight;c.weaponType=0;
    // Huître : jamais fatale au corps, bonus à la tête, un tir court tombe avant
    const perle=(y,q)=>{put(a,-7,43);const d=new V(6,y-.97,0).normalize();shoot(12,d,q);pas(60);return +(100-a.health).toFixed(1);};
    out.huitre=[perle(.3,1),perle(.85,1)];const portee=q=>{a.alive=false;const p=shoot(12,x(1),q)[0];let far=0;for(let i=0;i<400&&p.alive;i++){W.update(1/120);far=p.pos.x+13;}return +far.toFixed(1);};out.portee=[portee(.05),portee(1)];
    // Dégâts exacts : chaque arme à charge pleine, au corps puis à la tête, contre les cinq pilotes et les trois modes
    out.exact=[];for(const w of [0,5,10,2,12,13])for(const tete of [0,1])for(let h=0;h<5;h++){g.pvp.rule=h%3;put(a,-10.5,43);a.hero=h;const d=new V(2.5,(tete?.95:.35)-.97,0).normalize();
      const s=shoot(w,d.multiplyScalar(__WEAPONS__[w].speed),1);s.length=1;let vu=null;const o=g.ui.hud.damageNumber;g.ui.hud.damageNumber=(n)=>{vu=n};pas(40);g.ui.hud.damageNumber=o;
      const W0=__WEAPONS__[w],veut=Math.round((W0.damage+(W0.chargeDamage||0))*(tete?W0.head:1)),pris=100-Math.max(0,a.health);out.exact.push([w,tete,h,Math.min(100,veut)===pris&&vu===veut&&(pris>=100)===!a.alive,pris,vu,veut]);}
    g.pvp.rule=1;W.clear();
    // Bassins : 4 000 effets d'affilée
    for(let i=0;i<4000;i++){g.fx.ko(eye,c.body.up,'#f00');g.fx.impact(eye,c.body.up,'#0f0',6);}g.fx.update(1/60);
    out.bassins=[g.fx.nBeads,g.fx.nBursts,...g.fx.water.batches.map(m=>m.mesh.count<=m.max)];
    g.fx.move('inconnu',0,eye,x(1),'#fff');g.fx.update(5);g.fx.update(5);out.vide=[g.fx.nBeads,g.fx.nBursts];
    out.sons=g.errors;return out;
  });
  console.log(r);
  assert.equal(r.manta,7);assert.deepEqual(r.perles,[0,.075,.15]);assert.deepEqual(r.cotes,[-1,1,-1,1]);
  assert.ok(r.bloque&&r.arret[0]===0&&r.arret[1]&&r.libre);assert.deepEqual(r.arche,[12,1,true]);assert.deepEqual(r.meduse,[40,true,80,false]);assert.ok(r.trait===55||r.trait===72,'un trait, une blessure');
  assert.deepEqual(r.marteau,[0,0,85,35]);assert.equal(r.loin,0);assert.equal(r.murMarteau,0);
  assert.deepEqual(r.huitre,[70,98],'perle : corps et tête');assert.ok(r.portee[0]<8&&r.portee[1]>25,'portée selon la tension');assert.ok(r.bassins[0]<=620&&r.bassins[1]<=170&&r.bassins.slice(2).every(Boolean));
  assert.ok(r.exact.length===60&&r.exact.every((e)=>e[3]),'dégâts affichés, pris et prévus identiques : '+JSON.stringify(r.exact.filter((e)=>!e[3]).slice(0,5)));
  assert.deepEqual(r.exact.filter((e)=>e[4]>=100).map((e)=>e[0]+':'+e[1]).filter((v,i,t)=>t.indexOf(v)===i),['2:1'],'un seul tir mortel : Espadon à la tête');
  assert.deepEqual(r.vide,[0,0]);assert.deepEqual(errors,[]);assert.deepEqual(r.sons,[]);
}finally{await b.close()}

// Règles des tirs : nombres, alternance, obstacle devant le canon, rebond unique, filament, courbure, bassins bornés.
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
    // Résonance : un seul rebond entre deux murs
    wall(new V(-9,0,30),new V(-8.8,3,56));const q=shoot(7,x(56))[0];let flips=0,sg=1;
    for(let i=0;i<200&&W.list.length;i++){W.update(1/120);const n=Math.sign(q.vel.x);if(q.alive&&n!==sg){flips++;sg=n;}}out.rebonds=flips;
    // Anguille : second poulpe derrière un mur, puis visible
    const [a,z]=foes,put=(o,px,pz)=>{o.alive=true;o.health=100;o.protectT=0;o.body.pos.set(px,.97,pz);o.renderPos.copy(o.body.pos);};
    const eel=()=>{put(a,-10,43);put(z,-10,46.5);shoot(8,x(50));for(let i=0;i<20;i++)W.update(1/120);return [a.health<100,z.health<100];};
    wall(new V(-14,0,44.6),new V(-6,3,44.8));out.murFilament=eel();g.arena.raycast=real;g.arena.lineOfSight=sight;out.filament=eel();
    // Homard : une seule blessure par cible et par impact
    put(a,-10,43);z.alive=false;let hits=0;const apply=g._applyDamage.bind(g);g._applyDamage=(...k)=>{hits++;apply(...k);};shoot(6,x(34));for(let i=0;i<40;i++)W.update(1/120);out.homard=hits;g._applyDamage=apply;
    // Éclipse : courbure bornée
    put(a,-7,46);const e=shoot(9,x(39))[0];let turn=0;for(let i=0;i<12&&e.alive;i++){const d=e.vel.clone().normalize();W.update(1/120);turn=Math.max(turn,d.angleTo(e.vel.clone().normalize())*120);}out.courbure=+turn.toFixed(2);
    // Bassins : 4 000 effets d'affilée
    for(let i=0;i<4000;i++){g.fx.ko(eye,c.body.up,'#f00');g.fx.impact(eye,c.body.up,'#0f0',6);}g.fx.update(1/60);
    out.bassins=[g.fx.nBeads,g.fx.nBursts,...g.fx.water.batches.map(m=>m.mesh.count<=m.max)];
    g.fx.move('inconnu',0,eye,x(1),'#fff');g.fx.update(5);g.fx.update(5);out.vide=[g.fx.nBeads,g.fx.nBursts];
    out.sons=g.errors;return out;
  });
  console.log(r);
  assert.equal(r.manta,7);assert.deepEqual(r.perles,[0,.075,.15]);assert.deepEqual(r.cotes,[-1,1,-1,1]);
  assert.ok(r.bloque&&r.arret[0]===0&&r.arret[1]&&r.libre);assert.equal(r.rebonds,1);
  assert.deepEqual(r.murFilament,[true,false]);assert.deepEqual(r.filament,[true,true]);assert.equal(r.homard,1);
  assert.ok(r.courbure>.3&&r.courbure<=2.2);assert.ok(r.bassins[0]<=620&&r.bassins[1]<=170&&r.bassins.slice(2).every(Boolean));
  assert.deepEqual(r.vide,[0,0]);assert.deepEqual(errors,[]);assert.deepEqual(r.sons,[]);
}finally{await b.close()}

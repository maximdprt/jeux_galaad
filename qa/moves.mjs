// Les 15 mouvements Shift, mesurés dans le jeu : distance, durée, recharge, arrêt au mur, NaN, bots.
// Les valeurs attendues viennent de Claude-Eau/PROMPT.md, pas du code.
import assert from 'node:assert/strict';
import {jeu} from './jeu.mjs';

// d : distance (m) d'une phase ou totale, h : hauteur (m), t : durée (s), cd : recharge (s)
const SPEC={
  'volt-a':{d:3,t:.19,cd:3},'volt-b':{d:4,cd:3},'volt-c':{d:4,t:.42,cd:2.6},
  'perle-a':{d:4,cd:4},'perle-b':{h:2.8,cd:3},'perle-c':{d:7.8*1.35,t:1,cd:3},
  'atlas-a':{d:5,t:.46,cd:3.6},'atlas-b':{d:4,cd:2.6},'atlas-c':{h:3.4,t:.5,cd:3},
  'nimbus-a':{d:4,cd:2.5},'nimbus-b':{h:4.6,cd:4},'nimbus-c':{t:1.1,cd:4},
  'raja-a':{d:2.5*110*Math.PI/180,cd:3},'raja-b':{d:4.5,cd:3},'raja-c':{t:.75,cd:3.5},
};
const {browser,page,errors}=await jeu();
try{
  const report=await page.evaluate(()=>{
    const g=__game,DT=1/120;
    __QA__.seed(11);
    g.startSolo({mapIndex:0,rule:1,weapon:5,hero:0});
    g.matchState='playing';
    const V=g.local.body.pos.constructor;
    const box=(a,b)=>({a,b,distanceToPoint:p=>Math.hypot(Math.max(a[0]-p.x,0,p.x-b[0]),Math.max(a[1]-p.y,0,p.y-b[1]),Math.max(a[2]-p.z,0,p.z-b[2]))});
    // arène nue : un sol et les cales du cas testé, indépendants du décor des vraies cartes
    let blocks=[];
    const A=g.arena,UP=new V(0,1,0);
    A.pads=[];A.anchors=[];if(A.springs)A.springs=[];
    A.gravityAt=(p,o)=>{o.up=UP;o.source=null;o.strength=24;o.acc.set(0,-24,0);return o};
    A.raycast=(o,d,max=200)=>{
      let t=d.y<0?-o.y/d.y:Infinity,normal=new V(0,1,0),kind='planet';if(t<0)t=Infinity;
      for(const {a,b} of blocks){
        let near=-Infinity,far=Infinity,axis=0;
        ['x','y','z'].forEach((k,i)=>{
          if(Math.abs(d[k])<1e-9){if(o[k]<a[i]||o[k]>b[i])far=-Infinity;return}
          const u=(a[i]-o[k])/d[k],w=(b[i]-o[k])/d[k];if(Math.min(u,w)>near){near=Math.min(u,w);axis=k}far=Math.min(far,Math.max(u,w));
        });
        if(near>far||near<0||near>=t)continue;
        t=near;kind='obstacle';normal=new V();normal[axis]=-Math.sign(d[axis]);
      }
      return t>max?null:{t,normal,kind,point:o.clone().addScaledVector(d,t)};
    };
    A.lineOfSight=(p,q)=>!A.raycast(p,q.clone().sub(p).normalize(),p.distanceTo(q)-.04);
    A.resolveSphere=(p,v,r,u,c)=>{
      c.grounded=c.killed=false;c.impact=Math.max(0,-v.y);let floor=0;
      for(const {a,b} of blocks){
        if(p.x<=a[0]-r||p.x>=b[0]+r||p.z<=a[2]-r||p.z>=b[2]+r||p.y+r<=a[1]||p.y>=b[1]+r)continue;
        if(a[1]>0&&p.y+r<a[1]+.35&&v.y>0){p.y=a[1]-r;v.y=0;continue}
        if(p.y>=b[1]+r-.38&&v.y<=0){floor=Math.max(floor,b[1]);continue}
        const dx=p.x-(a[0]+b[0])/2,dz=p.z-(a[2]+b[2])/2,px=(b[0]-a[0])/2+r-Math.abs(dx),pz=(b[2]-a[2])/2+r-Math.abs(dz);
        if(px<pz){p.x+=Math.sign(dx)*px;if(dx*v.x<0)v.x=0}else{p.z+=Math.sign(dz)*pz;if(dz*v.z<0)v.z=0}
      }
      if(p.y<=floor+r&&v.y<=0){p.y=floor+r;v.y=0;c.grounded=true}
      return c;
    };
    const bare=boxes=>{blocks=boxes};
    const bot=g.combatants.find(c=>c.isBot);
    for(const c of g.combatants)if(c!==g.local&&c!==bot){c.alive=false;c.respawnT=1e9}
    const parked=c=>{c.body.placeAt(new V(30,.55,0),c.body.up)};
    // un bot dont on dicte les commandes passe par le même chemin que les vrais
    let order={};
    const think=()=>({moveX:0,moveY:0,jumpHeld:true,look:bot.look.clone(),fwd:new V(0,0,-1),moveHeld:true,...order});
    bot.brain={think,reset(){}};
    function run(c,hero,variant,o){
      const b=c.body,m=b.mover;
      const boxes=o.boxes||[];
      bare(boxes);
      parked(c===bot?g.local:bot);
      if(c===g.local)g.settings.moves[hero]=variant;
      c.setPilot(hero,variant);
      c.alive=true;c.health=100;c.protectT=9;
      b.placeAt(new V(...(o.pos||[0,.55,0])),b.up);
      c.fwd.set(0,0,-1);c.look.set(0,0,-1);
      order={};
      const step=(inp={})=>{
        const full={moveX:0,moveY:0,jumpHeld:true,moveHeld:true,...inp};
        if(c===bot)order=full;
        g._simStep(DT,c===bot?{moveX:0,moveY:0}:full,true);g.time+=DT;
        if(![b.pos.x,b.pos.y,b.pos.z,b.vel.x,b.vel.y,b.vel.z,c.move.t,c.move.dir.x,c.move.dir.y,c.move.dir.z].every(Number.isFinite))throw Error('NaN '+m.def.id);
      };
      if(!o.air)for(let i=0;i<12;i++)step();
      const start=b.pos.clone(),before=c.moveCharges;
      let ticks=0,path=0,top=0,prev=start.clone(),spent=0;
      const press={movePressed:true,...o.inp};
      // un bot réfléchit tous les 4 pas : on tient la commande jusqu'au départ, comme lui
      for(let i=0;i<4&&!c.move.id&&c.moveCharges===before;i++)step(press);
      if(!c.move.id&&c.moveCharges===before)return {id:m.def.id,denied:true};
      while(true){
        ticks++;path+=b.pos.distanceTo(prev);prev.copy(b.pos);top=Math.max(top,b.pos.y-start.y);
        if(!c.move.id||ticks>400)break;
        step(o.inp);
      }
      const end=b.pos.clone();
      spent=before-c.moveCharges;
      const inside=boxes.some(x=>x.distanceToPoint(b.pos)<b.radius-.02);
      // recharge : fenêtre de la seconde charge, puis délai
      let wait=0,windowT=0;
      while(m.window>0){step();windowT+=DT}
      while(!c.moveCharges&&wait<8){step();wait+=DT}
      return {id:m.def.id,name:m.def.name,d:+Math.hypot(end.x-start.x,end.z-start.z).toFixed(3),path:+path.toFixed(3),h:+top.toFixed(3),
        t:+(ticks*DT).toFixed(3),z:+end.z.toFixed(3),windowT:+windowT.toFixed(2),cd:+(wait*m.rate).toFixed(3),real:+wait.toFixed(2),spent,inside,charges:c.moveCharges};
    }
    const setup={'atlas-b':{pos:[0,4,0],air:true},'atlas-c':{boxes:[box([-3,-1,-5],[3,3.4,-1.6])]},'raja-c':{boxes:[box([.9,-1,-30],[3,9,30])]},'nimbus-c':{pos:[0,6,0],air:true}};
    const wall=box([-20,-1,-6],[20,9,-1.5]);
    const table=[];
    for(let hero=0;hero<5;hero++)for(let v=0;v<3;v++){
      const id=['volt','perle','atlas','nimbus','raja'][hero]+'-'+'abc'[v],o=setup[id]||{};
      const free=run(g.local,hero,v,o);
      const byBot=run(bot,hero,v,o);
      // même départ, mur à 1,5 m (à 2 m après le début de la course pour Paroi)
      const blocked=run(g.local,hero,v,{...o,boxes:id==='raja-c'?[...o.boxes,box([-20,-1,-9],[20,9,-3])]:[wall]});
      table.push({id,free,byBot,blocked});
    }

    // ---- règles communes
    const rules={};
    const L=g.local,B=L.body;
    const go=(hero,v,boxes=[],pos=[0,.55,0])=>{bare(boxes);parked(bot);g.settings.moves[hero]=v;L.setPilot(hero,v);B.placeAt(new V(...pos),B.up);L.fwd.set(0,0,-1);L.look.set(0,0,-1);for(let i=0;i<12;i++)tick()};
    const tick=(inp={})=>{g._simStep(DT,{moveX:0,moveY:0,jumpHeld:true,...inp},true);g.time+=DT};
    const S={movePressed:true};
    // diagonale normalisée et réorientation libre de la seconde vrille
    go(0,0);tick({...S,moveX:1,moveY:1});for(let i=0;i<30;i++)tick();
    rules.diagonal=[B.pos.x,B.pos.z];
    const mid=B.pos.clone();tick({...S,moveX:-1});for(let i=0;i<30;i++)tick();
    rules.second=[B.pos.x-mid.x,B.pos.z-mid.z];rules.afterTwo=L.moveCharges;
    const at=B.pos.clone();tick(S);for(let i=0;i<20;i++)tick();rules.third=B.pos.distanceTo(at);
    // tampon de 90 ms : 80 ms avant la fin s'enchaîne, 120 ms avant est ignoré
    const chain=early=>{go(0,0);tick(S);const total=23;for(let i=1;i<total-early;i++)tick();tick(S);for(let i=0;i<40;i++)tick();return L.moveCharges};
    rules.buffer=[chain(9),chain(15)];
    // maintenir la touche ne déclenche rien de plus
    go(0,0);tick({...S,moveHeld:true});for(let i=0;i<60;i++)tick({moveHeld:true});rules.held=L.moveCharges;
    // aucune seconde charge une fois la fenêtre passée
    go(0,0);tick(S);for(let i=0;i<23+100;i++)tick();rules.expired=L.moveCharges;
    // aller-retour de Perle par le même chemin
    go(1,0);const home=B.pos.clone();tick(S);for(let i=0;i<60;i++)tick();rules.away=B.pos.distanceTo(home);tick(S);let far=0;
    for(let i=0;i<60;i++){tick();far=Math.max(far,Math.abs(B.pos.x))}rules.back=B.pos.distanceTo(home);rules.offTrack=far;
    // ricochet : le mur renvoie 2 m en arrière
    go(0,1,[wall]);tick(S);while(L.move.phase===0&&L.move.id)tick();const hit=B.pos.clone();while(L.move.id)tick();rules.rebound=B.pos.z-hit.z;
    // grappin et mouvement ne se cumulent pas
    go(2,0,[box([-20,-1,-14],[20,14,-12])]);L.look.set(0,.4,-1).normalize();
    tick({...S,grapplePressed:true,grappleHeld:true});for(let i=0;i<10;i++)tick({grapplePressed:true,grappleHeld:true});
    rules.hookDuringMove=B.grapple.state;
    B.placeAt(new V(0,.55,0),B.up);tick({grapplePressed:true,grappleHeld:true});for(let i=0;i<40;i++)tick({grappleHeld:true});
    rules.hooked=B.grapple.state;tick({...S,grappleHeld:true});rules.moveDuringHook=L.move.id;rules.chargeKept=L.moveCharges;
    for(let i=0;i<14;i++)tick({grappleHeld:true});tick();tick(S);rules.moveAfterHook=L.move.id;
    // pas d'invincibilité pendant un mouvement, aucun dégât infligé par Bélier
    go(2,0);L.protectT=0;L.health=100;tick(S);g._applyDamage(L,20,null,5);rules.hurt=100-L.health;
    go(2,0);bot.body.placeAt(new V(0,.55,-3),B.up);bot.renderPos.copy(bot.body.pos);bot.protectT=0;bot.health=100;order={};tick(S);for(let i=0;i<50;i++)tick();rules.ram=bot.health;parked(bot);
    // Nimbus : pas de saut après l'ascenseur ; Alizé garde sa vitesse verticale et attend le sol
    go(3,1);tick(S);for(let i=0;i<64;i++)tick();const y0=B.vel.y;tick({jumpPressed:true});rules.jumpAfterLift=B.vel.y<=y0;
    go(3,0);tick({jumpPressed:true});for(let i=0;i<20;i++)tick();const vy=B.vel.y;tick(S);tick();rules.keepsRise=vy-B.vel.y;
    // plafond : l'ascenseur s'arrête dessous
    go(3,1,[box([-4,3,-4],[4,3.6,4])]);tick(S);let peak=0;for(let i=0;i<80;i++){tick();peak=Math.max(peak,B.pos.y)}rules.ceiling=peak+B.radius;
    // sensation de course et de saut
    go(1,2);let i=0;while(Math.hypot(B.vel.x,B.vel.z)<7.79&&i<100){tick({moveY:1});i++}
    const feel={accel:i*DT};const s0=B.pos.clone();i=0;while(Math.hypot(B.vel.x,B.vel.z)>.05&&i<100){tick();i++}feel.stop=i*DT;feel.slide=B.pos.distanceTo(s0);
    go(1,2);tick({jumpPressed:true});i=1;let apex=0,ta=0;while(!B.grounded&&i<300){tick();if(B.pos.y-.55>apex){apex=B.pos.y-.55;ta=i*DT}i++}Object.assign(feel,{jump:apex,rise:ta,air:i*DT});
    go(1,2);tick({jumpPressed:true});i=1;while(!B.grounded&&i<300){tick({jumpHeld:false});i++}feel.tap=i*DT;
    for(let k=0;k<60;k++)tick({moveY:1});const j0=B.pos.clone();tick({jumpPressed:true,moveY:1});while(!B.grounded)tick({moveY:1});feel.jumpLength=B.pos.distanceTo(j0);
    // 60 ms avant le sol, l'appui devient un saut complet et le saut en vol reste disponible
    go(1,2,[],[0,3,0]);B.placeAt(new V(0,3,0),B.up);while(B.pos.y-.55>-B.vel.y*.06||B.vel.y>-1)tick();tick({jumpPressed:true});let best=0;for(let k=0;k<60;k++){tick();best=Math.max(best,B.pos.y-.55)}feel.buffered=best;feel.airKept=!B.airUsed;

    // ---- vraies arènes : aucun mouvement ne franchit un mur ni un plancher
    let fuzz=0,crossed=[];
    for(let map=0;map<3;map++){
      if(!map)g._loadArena(1); // quitte l'arène nue
      g.startSolo({mapIndex:map,rule:1,weapon:5,hero:0});g.matchState='playing';
      const c=g.local,b=c.body,nav=g.arena.nav;
      for(const o of g.combatants)if(o!==c){o.alive=false;o.respawnT=1e9}
      for(let k=0;k<900;k++){
        const cell=Math.floor(Math.random()*nav.W*nav.H);
        const hero=k%5,v=Math.floor(k/5)%3;
        g.settings.moves[hero]=v;c.setPilot(hero,v);c.health=100;
        b.placeAt(new V(cell%nav.W-nav.W/2+.5,.55+(k%4===0?2:0),Math.floor(cell/nav.W)-nav.H/2+.5),b.up);
        const a=Math.random()*6.283;c.fwd.set(Math.sin(a),0,Math.cos(a));c.look.copy(c.fwd);
        const inp={moveX:Math.random()*2-1,moveY:Math.random()*2-1,moveHeld:true,jumpHeld:true};
        // départ hors des volumes : la collision ne doit pas avoir à le repousser
        const old=b.pos.clone(),dir=new V();
        g.arena.resolveSphere(b.pos,b.vel,b.radius,b.up,b.contact);
        if(b.pos.distanceTo(old)>.6||g.arena.volumes.blocked(b.pos.x,b.pos.y+.05,b.pos.z,b.radius*.8))continue; // jamais à l'intérieur d'un volume
        for(let i=0;i<70;i++){
          old.copy(b.pos);
          g._simStep(DT,{...inp,movePressed:i===0||i===26,jumpPressed:i===40},true);g.time+=DT;
          const l=dir.subVectors(b.pos,old).length();
          if(l>1e-4&&g.arena.raycast(old,dir.multiplyScalar(1/l),l))crossed.push([map,b.mover.def.id,old.toArray(),b.pos.toArray()]);
          if(!Number.isFinite(b.pos.x+b.pos.y+b.pos.z))throw Error('NaN arène');
        }
        fuzz++;
      }
    }
    return {table,rules,feel,fuzz,crossed:crossed.slice(0,4),nCrossed:crossed.length,errors:g.errors};
  });
  // clavier réel : un appui sur Maj tenu ne donne qu'un front, E lance le grappin
  await page.keyboard.down('ShiftLeft');
  const keys=await page.evaluate(()=>{const i=__game.input,a=i.read(.016),b=i.read(.016);return [a.movePressed,b.movePressed,b.moveHeld]});
  await page.keyboard.up('ShiftLeft');await page.keyboard.down('KeyE');
  keys.push(...await page.evaluate(()=>{const a=__game.input.read(.016);return [a.grapplePressed,a.grappleHeld,a.movePressed]}));
  await page.keyboard.up('KeyE');
  assert.deepEqual(keys,[true,false,true,true,true,false],'touches');
  console.log('mouvement        dist   trajet haut   durée  recharge (réelle)  mur z   bot');
  for(const {id,free:f,byBot:b,blocked:w} of report.table)console.log(id.padEnd(9),(f.name||'').padEnd(14),[f.d,f.path,f.h,f.t,f.cd,f.real,w.denied?'refus':w.z,b.path].join('  '));
  console.log(JSON.stringify(report.rules));console.log(JSON.stringify(report.feel));console.log('arènes',report.fuzz,'essais,',report.nCrossed,'traversées',JSON.stringify(report.crossed));
  const near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,`${m} : ${a} au lieu de ${b}`);
  assert.equal(report.table.length,15);
  for(const {id,free,byBot,blocked} of report.table){
    const s=SPEC[id];
    assert.ok(!free.denied&&!byBot.denied,id+' refusé');
    if(id==='atlas-b')near(free.d,s.d,.06,id+' distance');
    else if(id==='volt-b')near(free.d,s.d,.06,id+' distance');
    else if(id==='nimbus-a')near(free.d,s.d,.06,id+' distance');
    else if(s.d)near(free.path,s.d,.09,id+' distance');
    if(s.h)near(free.h,s.h,.06,id+' hauteur');
    if(s.t)near(free.t,s.t,.02,id+' durée');
    if(id==='nimbus-c')near(free.d/free.t,6,.1,id+' vitesse');
    near(free.cd,s.cd,.03,id+' recharge');
    assert.equal(free.spent,1,id+' charge dépensée une fois');
    near(byBot.path,free.path,.12,id+' identique pour un bot');
    if(!blocked.denied){assert.ok(!blocked.inside,id+' dans le mur');assert.ok(blocked.z>=(id==='raja-c'?-2.46:-.96),id+' traverse le mur '+blocked.z)}
    else assert.equal(id,'atlas-c','refusé devant un mur : '+id);
  }
  const r=report.rules;
  near(Math.hypot(...r.diagonal),3.05,.1,'diagonale');near(r.diagonal[0],-r.diagonal[1],.02,'diagonale à 45°');
  near(r.second[0],-3.05,.1,'seconde vrille réorientée');near(r.second[1],0,.02,'seconde vrille droite');
  assert.equal(r.afterTwo,0);assert.ok(r.third<.05,'troisième vrille gratuite');
  assert.deepEqual(r.buffer,[0,1],'tampon de 90 ms');assert.equal(r.held,1);assert.equal(r.expired,0);
  near(r.away,4,.15,'ressac aller');assert.ok(r.back<.2&&r.offTrack<.05,'ressac retour '+r.back);
  near(r.rebound,2,.05,'rebond');
  assert.equal(r.hookDuringMove,'idle');assert.equal(r.hooked,'attached');assert.equal(r.moveDuringHook,null);assert.equal(r.chargeKept,1);assert.equal(r.moveAfterHook,null);
  near(r.hurt,20*.81*.82,.01,'pas d’invincibilité');assert.equal(r.ram,100);
  assert.ok(r.jumpAfterLift);near(r.keepsRise,2*24/120,.02,'Alizé conserve la vitesse verticale');assert.ok(r.ceiling<=3.02,'plafond '+r.ceiling);
  assert.ok(report.feel.airKept&&report.feel.buffered>2.2,'tampon de saut au sol');
  assert.ok(report.fuzz>1500);assert.equal(report.nCrossed,0,'traversées');
  assert.deepEqual(report.errors,[]);assert.deepEqual(errors,[]);
  console.log('MOUVEMENTS OK');
}finally{if(errors.length)console.log(errors.slice(0,3));await browser.close()}

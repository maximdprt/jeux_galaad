// Mobilité sur les vraies collisions des trois arènes, sans navigateur : eau d'équipe, surf, plongée, ascension,
// balancier et les huit techniques E. Les valeurs attendues viennent du brief Gravipoulpe — Mobilité.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3 as V} from 'three';
globalThis.location??={search:''};
const {buildArchitecture}=await import('../src/world/architecture.js');
const {MAPS,HALF_X,HALF_Z,launchVelocity}=await import('../src/world/plans.js');
const {Body}=await import('../src/game/body.js');
const {Wet}=await import('../src/world/wet.js');
const {Waves}=await import('../src/game/waves.js');
const {TECHS,techOf,techNumber,techByNumber}=await import('../src/game/moves.js');
const {TUNE}=await import('../src/config.js');
const {cleanKeys,DEFAULT_KEYS}=await import('../src/core/input.js');
const UP=new V(0,1,0),DT=1/120,H=.55;
// même contrat que courts.js, sans rendu
function make(map){
  const {volumes}=buildArchitecture(map),anchors=map.anchors.map(([x,y,z])=>({pos:new V(x,y,z)}));
  const a={map,volumes,wet:new Wet(),waves:[],boundsRadius:90,anchors,time:0,
    gravityAt(p,g){g.up=UP;g.acc.set(0,map.music===5&&p.x*p.x+p.z*p.z<121?-15:-24,0);return g},
    resolveSphere:(p,v,r,u,c)=>volumes.resolveSphere(p,v,r,c),
    raycast(o,d,max=200,hooks=false){let t=volumes.trace(o.x,o.y,o.z,d.x,d.y,d.z,max),anchor=null;const c=volumes.cast;
      if(hooks)for(const q of anchors){const w=q.pos.clone().sub(o),al=w.dot(d),l=w.length();if(al>0&&l<t&&l<max&&l*l-al*al<1.96){anchor=q;t=l}}
      return t===Infinity?null:{t,anchor,kind:anchor?'anchor':'obstacle',point:anchor?anchor.pos.clone():o.clone().addScaledVector(d,t),normal:anchor?UP.clone():new V(c.nx,c.ny,c.nz)}},
    lineOfSight:(p,q)=>volumes.clear(p,q),
    tunnelAllowed(from,to,team){const d=from.distanceTo(to);return d>=2&&d<=10&&Math.abs(to.y-from.y)<=4.6&&(team===1?to.z>-33:to.z<33)&&!volumes.blocked(to.x,to.y+.6,to.z,.5)}};
  a.w=new Waves(a);return a;
}
const arenas=MAPS.map(make),A=arenas[0];
const fresh=(a=A)=>{a.wet.clear();a.w.clear();a.occupied=null;return a};
function body(a,x,y,z,hero=0,v=0,settle=20){const b=new Body();b.team=1;b.hero=hero;b.tank={pressure:1,pressureT:0};b.arena=a;b.placeAt(new V(x,y,z),UP);b.mover.equip(TECHS[hero][v]);if(settle)run(b,{},settle);return b}
function run(b,o={},n=1){const a=b.arena,ev=[];for(let i=0;i<n;i++){
  const q={fwd:new V(0,0,-1),look:new V(0,0,-1),moveX:0,moveY:0,...o,eye:b.pos.clone().addScaledVector(UP,.42+b.eyeOff)};
  if(i)q.jumpPressed=q.techPressed=q.grapplePressed=false;
  a.time+=DT;a.wet.update(a.time);a.w.update(DT);b.step(q,a,DT);ev.push(...b.events);b.events.length=0}
  assert.ok([...b.pos.toArray(),...b.vel.toArray()].every(Number.isFinite));return ev}
const names=ev=>ev.map(e=>e.type);
const line=(a,x,z0,z1,team=1,r=1.1,y=0)=>{for(let z=z0;z>=z1;z-=.8)a.wet.stamp(team,new V(x,y,z),UP,r)};
const wall=(a,p,n,h,team=1)=>{for(let y=.3;y<h;y+=.6)a.wet.stamp(team,new V(p[0],y,p[1]),new V(...n),1.1)};
const pace=b=>Math.hypot(b.vel.x,b.vel.z);
const near=(x,y,e,m)=>assert.ok(Math.abs(x-y)<=e,`${m} : ${x} au lieu de ${y}`);

test('zones mouillées : la dernière eau gagne, elles sèchent en 8 s, le champ lu est celui affiché',()=>{
  const a=fresh();a.wet.stamp(1,new V(-3,0,30),UP,1.2);
  assert.equal(a.wet.at(-3,.05,30),1);assert.equal(a.wet.at(-3,.05,27),0);
  a.wet.stamp(2,new V(-3,0,30),UP,1.2);assert.equal(a.wet.at(-3,.05,30),2);
  a.wet.update(a.time+=7);assert.equal(a.wet.at(-3,.05,30),2);
  for(let i=0;i<15;i++)a.wet.update(a.time+=.1);assert.equal(a.wet.at(-3,.05,30),0);assert.equal(a.wet.stamps.length,0);
  assert.ok(a.wet.data.every(v=>v===0));
});

test('surf : +40 %, élan gardé au saut, eau adverse et sol sec sans bonus',()=>{
  const a=fresh();line(a,-3,34,16);const b=body(a,-3,H,33);
  run(b,{moveY:1,surfHeld:true},60);assert.ok(b.surf);near(pace(b),TUNE.runSpeed*1.4,.1,'surf');
  run(b,{moveY:1,surfHeld:true,jumpPressed:true,jumpHeld:true},12);assert.ok(!b.grounded&&pace(b)>10.5,'élan au saut '+pace(b));
  fresh();const c=body(a,-3,H,33);run(c,{moveY:1,surfHeld:true},50);near(pace(c),TUNE.runSpeed,.1,'à sec');
  line(a,-3,34,16,2);const d=body(a,-3,H,33);run(d,{moveY:1,surfHeld:true},50);assert.ok(!d.surf&&pace(d)<TUNE.runSpeed,'eau adverse');
});

test('surf : 0,25 s de grâce en sortant de l’eau',()=>{
  const a=fresh();line(a,-3,34,31);const b=body(a,-3,H,33);let out=0,left=false;
  for(let i=0;i<200;i++){run(b,{moveY:1,surfHeld:true});if(b.under!==1&&b.pos.z<31)left=true;if(left&&b.surf)out+=DT}
  near(out,.25,.03,'grâce');
});

test('plongée : silhouette basse, sortie au tir, C avant Maj, flaque séchée',()=>{
  const a=fresh();line(a,-3,34,16,1,1.3);const b=body(a,-3,H,33);
  assert.ok(names(run(b,{diveHeld:true,surfHeld:true},10)).includes('dive'));
  assert.ok(b.dive&&!b.surf);assert.equal(b.radius,.3);near(b.pos.y,.3,.02,'hauteur');
  run(b,{diveHeld:true,moveY:1},50);near(pace(b),TUNE.runSpeed*1.2,.15,'allure');
  assert.ok(names(run(b,{diveHeld:true,fireHeld:true},3)).includes('emerge'));assert.equal(b.radius,H);
  run(b,{diveHeld:true},20);assert.ok(b.dive);run(b,{diveHeld:true},120*9);assert.ok(!b.dive,'émerge quand la flaque a séché');near(b.pos.y,H,.03,'debout');
  fresh();const c=body(a,-3,H,33);run(c,{diveHeld:true},10);assert.ok(!c.dive,'à sec');
});

test('plongée sous un obstacle bas : reste au ras du sol jusqu’au dégagement, même flaque expirée',()=>{
  const a=make(MAPS[0]);a.volumes.add({x:-3,z:29,w:6,d:2,top:1.3,bottom:.75});line(a,-3,34,24,1,1.3);
  const b=body(a,-3,H,32);run(b,{diveHeld:true},10);let n=0;while(b.pos.z>29&&n++<200)run(b,{diveHeld:true,moveY:1});
  run(b,{},30);assert.ok(b.dive,'coincé debout sous la barre');run(b,{},120*9);assert.ok(b.dive&&b.under===0);
  n=0;while(b.pos.z>26&&n++<400)run(b,{moveY:1});assert.ok(!b.dive&&b.radius===H,'émerge une fois dehors');
  const c=body(a,-3,H,32);c.arena.wet.clear();n=0;while(n++<120)run(c,{moveY:1});assert.ok(c.pos.z>30,'debout, la barre arrête');
});

test('ascension : Espace tenu sur un mur mouillé allié, rebord franchi, rien à sec ni sur l’eau adverse',()=>{
  // tour de Quai Azur : x 25,5 z 13, rayon 2,25, haut 6,4
  const go=team=>{const a=fresh();if(team)wall(a,[25.5,15.25],[0,0,1],6.4,team);const b=body(a,25.5,H,16.4);const ev=[];let top=0;for(let i=0;i<220;i++){ev.push(...names(run(b,{moveY:1,jumpHeld:true,jumpPressed:i===0})));top=Math.max(top,b.pos.y)}return {ev,top,b}};
  const up=go(1);assert.ok(up.ev.includes('climb')&&up.ev.includes('vault'),up.ev.join());assert.ok(up.top>6.9,'sommet '+up.top);
  assert.ok(!go(0).ev.includes('climb'));assert.ok(!go(2).ev.includes('climb'));
  const a=fresh();wall(a,[25.5,15.25],[0,0,1],6.4);const b=body(a,25.5,H,16);run(b,{moveY:1,jumpHeld:true},50);assert.ok(b.climb);const y=b.pos.y;run(b,{moveY:1},25);assert.ok(!b.climb&&b.pos.y<y,'relâcher décroche');
});

test('balancier : arc tendu, départ tangent, corde coupée, points refusés',()=>{
  const a=fresh(),b=body(a,0,H,33);const look=new V(0,10.5,22).sub(new V(0,.97,33)).normalize();
  let far=0;for(let i=0;i<150;i++){run(b,{look,moveY:1,grapplePressed:i===0,grappleHeld:true});if(b.grapple.state==='attached')far=Math.max(far,b.pos.distanceTo(b.grapple.point)-b.grapple.length)}
  assert.equal(b.grapple.state,'attached');assert.ok(far<.4,'corde étirée de '+far);
  assert.ok(b.pos.z<21&&b.vel.z<-8&&b.vel.y>0,'arc '+[...b.pos.toArray(),...b.vel.toArray()]);
  const v=b.vel.clone();run(b,{moveY:1});assert.ok(b.vel.distanceTo(v)<1,'élan gardé au départ');
  const c=body(a,0,H,33);c.airT=0;run(c,{look:new V(0,-.5,-1).normalize(),grapplePressed:true,grappleHeld:true},5);assert.notEqual(c.grapple.state,'attached','le sol n’est pas un point d’accroche');
  const d=body(a,0,H,33);run(d,{look,grapplePressed:true,grappleHeld:true},30);assert.equal(d.grapple.state,'attached');a.lineOfSight=()=>false;
  assert.ok(names(run(d,{look,grappleHeld:true})).includes('grappleBreak'));a.lineOfSight=(p,q)=>a.volumes.clear(p,q);
  const e=body(a,0,H,33);run(e,{look,grapplePressed:true,grappleHeld:true},20+4.2/DT|0);assert.notEqual(e.grapple.state,'attached','4 s au plus');
});

test('E invalide : refusé, charge gardée, une seule technique par pression',()=>{
  const cases=[[0,0,H],[0,1,4],[1,0,4],[1,1,H],[2,0,H],[2,1,4],[3,0,H],[4,0,H]];
  for(const [h,v,y] of cases){const a=fresh(),b=body(a,-3,y,30,h,v,y>1?1:20);const ev=run(b,{techPressed:true,techHeld:true},2);
    assert.ok(names(ev).includes('moveDenied'),TECHS[h][v].id+' aurait dû être refusée');assert.equal(b.mover.charges,1);assert.equal(b.mover.cd,0)}
  const a=fresh(),b=body(a,-3,H,30,0,1);const ev=[];for(let i=0;i<1100;i++)ev.push(...run(b,{techPressed:i===0,techHeld:true}));
  assert.equal(ev.filter(e=>e.type==='move').length,1,'maintenir ne relance pas');
});

test('recharges du brief, passif de Volt appliqué une fois',()=>{
  const want={demitour:3,tornade:8,vague:16,tunnel:12,meteore:8,rebond:6,propulsion:6,ventouses:5};
  for(const t of TECHS.flat()){assert.equal(t.cooldown,want[t.id]);assert.equal(techByNumber(techNumber(t.id)),t)}
  assert.equal(techOf(0,7).id,'demitour','choix inconnu : technique par défaut');assert.equal(techOf(3,1).id,'propulsion');
  const a=fresh(),b=body(a,-3,H,30,0,1);b.mover.rate=1.15;run(b,{techPressed:true},62);let t=0;while(!b.mover.charges&&t<9){run(b);t+=DT}near(t,8/1.15,.1,'Volt');
});

test('Volt : demi-tour garde l’élan',()=>{
  const a=fresh();line(a,-3,34,16);const b=body(a,-3,H,33);run(b,{moveY:1,surfHeld:true},60);run(b,{surfHeld:true,techPressed:true},24);
  assert.ok(b.vel.z>10,'repart en arrière '+b.vel.z);
  const c=body(a,-3,H,33);run(c,{moveY:1,surfHeld:true},60);run(c,{moveX:1,surfHeld:true,techPressed:true},24);assert.ok(c.vel.x>10&&Math.abs(c.vel.z)<1.5,'vers la droite');
});

test('Perle : la déferlante porte 10 m, n’emporte personne, s’effondre au mur ; le tunnel sort dans l’autre flaque',()=>{
  const a=fresh(),b=body(a,-3,H,34,1,0);assert.ok(names(run(b,{techPressed:true})).includes('move'));
  const w=a.w.launch(1,b.pos,b.mover.state.dir,b.mover.def,b);
  const ami=body(a,-3,H,31),place=ami.pos.clone();for(let i=0;i<140;i++){run(b);run(ami,{surfHeld:true,jumpPressed:i===30})}
  assert.ok(!('ride' in ami)&&Math.hypot(ami.pos.x-place.x,ami.pos.z-place.z)<.05,'aucun passager, même avec Maj');near(34-w.pos.z,10,.3,'portée');assert.equal(a.wet.at(-3,.05,28),1,'la vague mouille son passage');
  const e=body(a,-3,H,34);
  const stop=a.w.launch(1,new V(25.5,H,18),new V(0,0,-1),TECHS[1][0]);run(e,{},60);assert.ok(stop.dead&&stop.choc&&stop.pos.z>15,'mur : la crête s’effondre');assert.ok(w.dead&&!w.choc,'en bout de course, sans choc');

  fresh();line(a,-3,34,32,1,1.3);line(a,-3,27,26,1,1.3);const look=new V(0,-.97,-6.6).normalize();
  const t=body(a,-3,H,33,1,1);run(t,{look,techPressed:true},20);near(t.pos.z,33,.1,'annonce : encore à l’entrée');run(t,{},35);near(t.pos.z,26.4,.6,'sortie');assert.ok(t.mover.cd>11);
  const s=body(a,-3,H,33,1,1);run(s,{look,techPressed:true},10);a.occupied=()=>true;run(s,{},50);near(s.pos.z,33,.1,'sortie bouchée : reste à l’entrée');assert.equal(s.mover.charges,1);assert.equal(s.mover.cd,0);
});

test('Atlas : le salto ne retarde pas la chute et suit la distance au sol',()=>{
  const b=body(fresh(),-3,6,30,2,0,0);run(b,{techPressed:true},1);near(b.vel.y,-34,.5,'vitesse dès la validation');let last=-1;
  while(b.mover.active&&!b.mover.state.phase){assert.ok(b.mover.state.chute>=last);last=b.mover.state.chute;run(b)}assert.ok(last>.8,'chute '+last);
});

test('Atlas : météore à plus de 2 m, rebond plus haut à la compression',()=>{
  const a=fresh(),b=body(a,-3,3.2,30,2,0,0);const ev=run(b,{techPressed:true},50);assert.deepEqual(ev.filter(e=>e.type==='move').map(e=>e.phase),[0,1]);
  const low=body(a,-3,2.3,30,2,0,0);assert.ok(names(run(low,{techPressed:true})).includes('moveDenied'));
  const hop=wait=>{const c=body(fresh(),-3,H,30,2,1);run(c,{techPressed:true},wait);let top=0;for(let i=0;i<110;i++){run(c,{jumpPressed:i===0,jumpHeld:true});top=Math.max(top,c.pos.y-H)}return top};
  const good=hop(48),early=hop(12);assert.ok(good>5&&early<2.6,`${good} contre ${early}`);
});

test('Nimbus : 30 % du réservoir pour 1,5 s, proportionnel, arrêt à vide ; Raja : 3 s sous une dalle',()=>{
  const a=fresh(),fly=(n,p=1)=>{const b=body(a,-3,3.5,33,3,0,2);b.tank.pressure=p;run(b,{look:new V(0,.4,-1).normalize(),techPressed:true,techHeld:true},n);return b};
  near(1-fly(200).tank.pressure,.3,.01,'plein');near(1-fly(90).tank.pressure,.15,.01,'moitié');
  const dry=fly(60,.05);assert.equal(dry.tank.pressure,0);assert.ok(!dry.mover.active&&dry.mover.cd>5);
  const s=body(a,18,2,2,4,0,0);run(s,{techPressed:true,techHeld:true},100);assert.ok(s.mover.active&&s.pos.y>2.6,'collé '+s.pos.y);
  run(s,{techHeld:true},330);assert.ok(!s.mover.active&&s.pos.y<1,'3 s au plus');near(s.mover.cd,4.5,.5,'recharge après libération');
});

test('un tremplin interrompt la technique et on atterrit sur la cible',()=>{
  for(const a of arenas)for(const pad of a.map.pads)for(const [h,v] of [[0,1],[2,1],[1,0]]){
    const b=body(fresh(a),pad.x,H,pad.z,h,v,3);run(b,{techPressed:true});
    b.pos.set(pad.x,H,pad.z);b.vel.copy(launchVelocity(new V(pad.x,0,pad.z),new V(...pad.to)));b.mover.cancel();b.grounded=false;b.launched=true;
    let n=0;do run(b);while(!b.grounded&&n++<600);
    assert.ok(Math.hypot(b.pos.x-pad.to[0],b.pos.z-pad.to[2])<2.5&&Math.abs(b.pos.y-H-pad.to[1])<.6,`${a.map.name} ${[pad.x,pad.z]} -> ${b.pos.toArray()}`);
  }
});

test('4500 parties de cache-cache au hasard : aucun mur, sol ou plafond traversé, aucune valeur non finie',()=>{
  let seed=7;const rnd=()=>(seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9>>>0)/2**32;
  const crossed=[],used={},dir=new V(),old=new V(),ALL=TECHS.flatMap((l,h)=>l.map((_,v)=>[h,v]));
  for(const a of arenas){
    fresh(a);
    for(let k=0;k<1500;k++){
      const [h,v]=ALL[k%8],y=H+[0,4,8,2][(k>>3)%4],p=new V((rnd()-.5)*2*(HALF_X-1),y,(rnd()-.5)*2*(HALF_Z-1));
      const probe=p.clone();a.resolveSphere(probe,new V(),H,UP,{});if(probe.distanceTo(p)>.01||a.volumes.blocked(p.x,p.y,p.z,H*.8))continue;
      const b=body(a,p.x,p.y,p.z,h,v,0),ang=rnd()*6.283,fwd=new V(Math.sin(ang),0,Math.cos(ang)),look=fwd.clone().setY(rnd()*1.6-.5).normalize();
      // tout est mouillé autour, murs compris : chaque geste a sa chance
      for(let i=0;i<4;i++)a.wet.stamp(1,new V(p.x+fwd.x*i*1.5,Math.max(0,p.y-H+i*.7),p.z+fwd.z*i*1.5),UP,1.6);
      const tunnel=h===1&&v===1;if(tunnel){look.copy(fwd).setY(-.2).normalize();for(let i=0;i<9;i++)a.wet.stamp(1,new V(p.x+fwd.x*i,p.y-H,p.z+fwd.z*i),UP,1.3)}
      const o={fwd,look,moveX:rnd()*2-1,moveY:rnd()*1.4-.4,surfHeld:(k>>3)%3===0,diveHeld:(k>>3)%3===1&&!tunnel,techHeld:true,jumpHeld:(k>>3)%2===0,grappleHeld:true};
      for(let i=0;i<130;i++){
        old.copy(b.pos);const was=b.dive;
        const ev=run(b,{...o,diveHeld:o.diveHeld&&i<70,techPressed:i===10||i===45,jumpPressed:!tunnel&&i===30||i===60,grapplePressed:i===75});
        let jump=was!==b.dive;for(const e of ev){if(e.type==='move'){used[e.id]=(used[e.id]||0)+1;if(e.id==='tunnel'&&e.phase)jump=true}else used[e.type]=(used[e.type]||0)+1}
        if(Math.abs(b.pos.x)>HALF_X||Math.abs(b.pos.z)>HALF_Z||b.pos.y<b.radius-.05)crossed.push(['hors limites',h,v,b.pos.toArray()]);
        const l=dir.subVectors(b.pos,old).length();
        if(!jump&&l>1e-4&&a.raycast(old,dir.multiplyScalar(1/l),l))crossed.push([a.map.name,h,v,b.dive,b.climb,old.toArray().map(x=>+x.toFixed(2)),b.pos.toArray().map(x=>+x.toFixed(2))]);
      }
    }
  }
  for(const t of TECHS.flat())assert.ok(used[t.id]>5,t.id+' '+JSON.stringify(used));
  for(const t of ['dive','emerge','surf','climb','vault','grappleAttach','grappleRelease'])assert.ok(used[t]>5,t+' '+JSON.stringify(used));
  assert.deepEqual(crossed.slice(0,5),[],crossed.length+' traversées');
});

test('touches : positions physiques, remappage sûr',()=>{
  assert.deepEqual(cleanKeys(null),DEFAULT_KEYS);assert.equal(cleanKeys({dive:'KeyX'}).dive,'KeyX');
  assert.deepEqual(cleanKeys({dive:'KeyW'}),DEFAULT_KEYS);assert.deepEqual(cleanKeys({dive:'KeyE'}),DEFAULT_KEYS,'doublon refusé');
});

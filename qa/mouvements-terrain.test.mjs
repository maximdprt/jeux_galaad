// Les 15 mouvements sur les vraies collisions des trois arènes, sans navigateur : rampes, dalles, tremplins, murs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3 as V} from 'three';
globalThis.location??={search:''};
const {buildArchitecture}=await import('../src/world/architecture.js');
const {MAPS,HALF_X,HALF_Z,launchVelocity}=await import('../src/world/plans.js');
const {Body}=await import('../src/game/body.js');
const {MOVES}=await import('../src/game/moves.js');
const UP=new V(0,1,0),DT=1/120,ALL=MOVES.flat();
const arenas=MAPS.map(map=>{
  const {volumes}=buildArchitecture(map);
  return {map,volumes,boundsRadius:90,anchors:map.anchors.map(([x,y,z])=>({pos:new V(x,y,z)})),
    gravityAt(p,g){g.up=UP;g.strength=map.music===5&&p.x*p.x+p.z*p.z<121?15:24;g.acc.set(0,-g.strength,0);return g},
    resolveSphere:(p,v,r,u,c)=>volumes.resolveSphere(p,v,r,c),
    raycast(o,d,max=200){const t=volumes.trace(o.x,o.y,o.z,d.x,d.y,d.z,max),c=volumes.cast;
      return t===Infinity?null:{t,point:o.clone().addScaledVector(d,t),normal:new V(c.nx,c.ny,c.nz),kind:c.solid?'obstacle':'planet'}},
    lineOfSight:(a,b)=>volumes.clear(a,b)};
});
const input=(o={})=>({fwd:new V(0,0,-1),look:new V(0,0,-1),eye:new V(),moveX:0,moveY:0,jumpHeld:true,moveHeld:true,...o});
function body(arena,def,x,y,z,settle=30){
  const b=new Body();b.placeAt(new V(x,y,z),UP);b.mover.equip(def);
  for(let i=0;i<settle;i++)b.step(input(),arena,DT);
  b.events.length=0;return b;
}
const shift=(b,arena,inp)=>{b.step({...inp,movePressed:true},arena,DT);let n=1;while(b.mover.active&&n<400){b.step(inp,arena,DT);n++}return n};

test('mouvements au sol : même longueur en montée et en descente, sans décoller ni traverser la rampe',()=>{
  let ramps=0;
  for(const arena of arenas)for(const [x0,z0,x1,z1,,y0,y1] of arena.map.ramps){
    const along=new V(x1-x0,0,z1-z0),length=along.length();along.normalize();
    for(const id of ['volt-a','perle-a','atlas-a'])for(const way of [1,-1]){
      const def=ALL.find(m=>m.id===id),k=way>0?.12:.88;
      const b=body(arena,def,x0+(x1-x0)*k,y0+(y1-y0)*k+1.1,z0+(z1-z0)*k);
      const start=b.pos.clone(),dir=along.clone().multiplyScalar(way);
      shift(b,arena,input({fwd:dir}));
      const run=Math.hypot(b.pos.x-start.x,b.pos.z-start.z);
      assert.ok(Math.abs(run-def.distance)<.12,`${arena.map.name} rampe ${[x0,z0]} ${id} ${way} : ${run}`);
      const at=((b.pos.x-x0)*along.x+(b.pos.z-z0)*along.z)/length,floor=y0+(y1-y0)*Math.max(0,Math.min(1,at));
      assert.ok(Math.abs(b.pos.y-.55-floor)<.5,`${arena.map.name} ${id} hauteur ${b.pos.y-.55} pour ${floor}`);
      ramps++;
    }
  }
  assert.ok(ramps>100,ramps+' essais');
});

test('un mouvement engagé sur un tremplin laisse la place au lancer et on atterrit sur la cible',()=>{
  for(const arena of arenas)for(const pad of arena.map.pads)for(const id of ['atlas-a','volt-a','perle-c','nimbus-a']){
    const def=ALL.find(m=>m.id===id),b=body(arena,def,pad.x,.55,pad.z,3);
    b.step(input({movePressed:true}),arena,DT);
    b.placeAt(new V(pad.x,.55,pad.z),UP);b.step(input({movePressed:true}),arena,DT);
    // ce que fait game.js au contact d'un tremplin
    b.pos.set(pad.x,.55,pad.z);b.vel.copy(launchVelocity(new V(pad.x,0,pad.z),new V(...pad.to)));b.mover.cancel();b.grounded=false;b.launched=true;
    assert.ok(!b.mover.active);
    let n=0;do{b.step(input(),arena,DT);n++}while(!b.grounded&&n<600);
    assert.ok(Math.hypot(b.pos.x-pad.to[0],b.pos.z-pad.to[2])<2.5&&Math.abs(b.pos.y-.55-pad.to[1])<.6,`${arena.map.name} ${id} ${[pad.x,pad.z]} -> ${b.pos.toArray()}`);
  }
});

test('Treuil : monte sur les dalles à 3,5 m au plus, jamais sur celles de 4 m depuis le sol',()=>{
  const def=ALL.find(m=>m.id==='atlas-c');let climbed=0;
  for(const arena of arenas)for(const [x,z,w,d,h] of arena.map.blocks){
    if(h<1||h>3.5)continue;
    for(const s of [-1,1]){
      const b=body(arena,def,x,.55,z+s*(d/2+1));
      if(Math.hypot(b.pos.x-x,b.pos.z-(z+s*(d/2+1)))>.05||b.pos.y>.6)continue; // emplacement encombré
      shift(b,arena,input({fwd:new V(0,0,-s)}));
      if(b.events.some(e=>e.type==='moveDenied'))continue;
      for(let i=0;i<30;i++)b.step(input(),arena,DT);
      assert.ok(b.pos.y>1,`${arena.map.name} bloc ${[x,z,h]} : ${b.pos.toArray()}`);climbed++;
    }
  }
  assert.ok(climbed>60,climbed+' montées');
});

test('4500 départs au hasard : ni mur, ni dalle, ni rampe traversés, aucune valeur non finie',()=>{
  let seed=7;const rnd=()=>(seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9>>>0)/2**32;
  const crossed=[],used=new Map(),dir=new V(),old=new V();
  for(const arena of arenas)for(let k=0;k<1500;k++){
    const def=ALL[k%15],b=new Body();b.hero=Math.floor((k%15)/3);
    const y=.55+[0,4,8,2][k%4];b.placeAt(new V((rnd()-.5)*2*(HALF_X-1),y,(rnd()-.5)*2*(HALF_Z-1)),UP);b.mover.equip(def);
    old.copy(b.pos);arena.resolveSphere(b.pos,b.vel,b.radius,UP,b.contact);
    if(b.pos.distanceTo(old)>.01||arena.volumes.solids.some(o=>arena.raycast(b.pos,UP,.3)))continue;
    const a=rnd()*6.283,inp=input({fwd:new V(Math.sin(a),0,Math.cos(a)),moveX:rnd()*2-1,moveY:rnd()*2-1});
    for(let i=0;i<110;i++){
      old.copy(b.pos);
      b.step({...inp,movePressed:i===10||i===40,jumpPressed:i===60},arena,DT);
      assert.ok([b.pos.x,b.pos.y,b.pos.z,b.vel.x,b.vel.y,b.vel.z].every(Number.isFinite),def.id);
      for(const e of b.events)if(e.type==='move')used.set(def.id,(used.get(def.id)||0)+1);
      b.events.length=0;
      const l=dir.subVectors(b.pos,old).length();
      if(l>1e-4&&arena.raycast(old,dir.multiplyScalar(1/l),l))crossed.push([arena.map.name,def.id,old.toArray().map(x=>+x.toFixed(2)),b.pos.toArray().map(x=>+x.toFixed(2))]);
      if(Math.abs(b.pos.x)>HALF_X||Math.abs(b.pos.z)>HALF_Z||b.pos.y<.5)crossed.push(['hors limites',def.id,b.pos.toArray()]);
    }
  }
  assert.equal(used.size,15,'mouvements exercés : '+[...used.keys()]);
  assert.deepEqual(crossed.slice(0,5),[],crossed.length+' traversées');
});

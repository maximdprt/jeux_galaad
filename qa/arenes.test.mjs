// Vérifie les trois plans sans navigateur : node --test qa/arenes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,HALF_X,HALF_Z,LANES} from '../src/world/plans.js';
import {buildArchitecture} from '../src/world/architecture.js';
import {buildNavigation} from '../src/world/navigation.js';
const R=.55;
for(const map of MAPS){
  const {volumes,kit}=buildArchitecture(map);
  const nav=buildNavigation(volumes,2*HALF_X,2*HALF_Z);
  const spawns=[1,-1].map(s=>LANES.map(x=>[x*s,41*s]));
  const triangles=[...kit.batches].reduce((n,[,b])=>n+b.index.length/3,0);
  console.log(map.name,'solides',volumes.solids.length,'ronds',volumes.rounds.length,'triangles',triangles,'lots',kit.batches.size,'noeuds',nav.count);

  test(map.name+' : chaque plateforme se rejoint à pied depuis chaque apparition',()=>{
    for(const team of spawns)for(const [x,z] of team){
      const seen=nav.reach(x,R,z);
      map.decks.forEach(([dx,dz,w,d,y,yaw=0],i)=>{
        let total=0,ok=0;
        for(let n=0;n<nav.count;n++){
          if(Math.abs(nav.ys[n]-y)>.01)continue;
          const a=nav.x(n)-dx,b=nav.z(n)-dz,c=Math.cos(yaw),s=Math.sin(yaw);
          if(Math.abs(a*c-b*s)>w/2||Math.abs(a*s+b*c)>d/2)continue;
          total++;ok+=seen[n];
        }
        assert.ok(total>3&&ok/total>.97,`dalle ${i} (${dx},${dz},${y}) depuis ${x},${z} : ${ok}/${total}`);
      });
      const ground=[...nav.free].filter(Boolean).length;
      let reached=0;for(let n=0;n<nav.count;n++)if(nav.ys[n]===0)reached+=seen[n];
      assert.ok(reached/ground>.99,`sol accessible ${reached}/${ground} depuis ${x},${z}`);
    }
  });
  test(map.name+' : deux accès à pied distincts par position haute',()=>{
    // On supprime une rampe à la fois : aucune dalle ne doit devenir inaccessible.
    map.ramps.forEach((r,k)=>{
      const v=buildArchitecture({...map,ramps:map.ramps.filter((_,i)=>i!==k)}).volumes;
      const n=buildNavigation(v,2*HALF_X,2*HALF_Z),seen=n.reach(8,R,41);
      map.decks.forEach(([dx,dz,,,y])=>{
        let ok=false;
        for(let i=0;i<n.count;i++)if(seen[i]&&Math.abs(n.ys[i]-y)<.01&&Math.hypot(n.x(i)-dx,n.z(i)-dz)<3.5){ok=true;break;}
        assert.ok(ok,`sans la rampe ${r} la dalle (${dx},${dz},${y}) est coupée`);
      });
    });
  });
  test(map.name+' : aucune apparition visible depuis la base adverse',()=>{
    for(const [ax,az] of spawns[0])for(const [bx,bz] of spawns[1])for(const h of [.2,.97,1.15])
      assert.ok(!volumes.clear({x:ax,y:.97,z:az},{x:bx,y:h,z:bz}),`${ax},${az} voit ${bx},${bz}`);
  });
  test(map.name+' : aucune apparition visible depuis une position haute adverse ou centrale',()=>{
    const seen=[],walk=nav.reach(8,R,41);
    for(let n=0;n<nav.count;n++){
      if(!walk[n]||nav.z(n)>6||nav.ys[n]<3.9)continue;
      for(const [x,z] of spawns[0])if(volumes.clear({x:nav.x(n),y:nav.ys[n]+.97,z:nav.z(n)},{x,y:.97,z}))seen.push([nav.x(n),nav.ys[n],nav.z(n),x]);
    }
    assert.equal(seen.length,0,JSON.stringify(seen.slice(0,5)));
  });
  test(map.name+' : cercle de capture dégagé, apparitions et tremplins libres',()=>{
    for(let a=0;a<64;a++)for(const r of [0,2,4,5.8])
      assert.ok(!volumes.blocked(r*Math.cos(a/64*6.2832),1.4,r*Math.sin(a/64*6.2832),1.4),'cercle encombré');
    for(const [x,z] of spawns.flat())assert.ok(!volumes.blocked(x,R,z,.9),`apparition ${x},${z}`);
    for(const p of map.pads)assert.ok(!volumes.blocked(p.x,R,p.z,.8),`tremplin ${p.x},${p.z}`);
    for(const [x,z] of map.springs)assert.ok(!volumes.blocked(x,R,z,1),`source ${x},${z}`);
    for(const [x,y,z] of map.anchors)assert.ok(!volumes.blocked(x,y,z,.7),`ancre ${x},${y},${z}`);
  });
  test(map.name+' : équité par demi-tour',()=>{
    for(let i=0;i<nav.free.length;i++)if(nav.free[i]!==nav.free[nav.free.length-1-i]){
      const x=i%nav.W-HALF_X+.5,z=Math.floor(i/nav.W)-HALF_Z+.5;assert.fail(`dissymétrie en ${x},${z}`);
    }
  });
  test(map.name+' : faces orientées vers leurs normales',()=>{
    for(const [key,b] of kit.batches){
      if(key==='verre')continue;
      let bad=0;
      const P=b.position,N=b.normal;
      for(let i=0;i<b.index.length;i+=3){
        const [p,q,r]=[b.index[i]*3,b.index[i+1]*3,b.index[i+2]*3];
        const ux=P[q]-P[p],uy=P[q+1]-P[p+1],uz=P[q+2]-P[p+2],vx=P[r]-P[p],vy=P[r+1]-P[p+1],vz=P[r+2]-P[p+2];
        const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
        const d=nx*(N[p]+N[q]+N[r])+ny*(N[p+1]+N[q+1]+N[r+1])+nz*(N[p+2]+N[q+2]+N[r+2]);
        if(d<-1e-7)bad++;
        if(!Number.isFinite(d))assert.fail('sommet non fini '+key);
      }
      assert.ok(bad/(b.index.length/3)<.02,`${key} : ${bad} triangles retournés sur ${b.index.length/3}`);
    }
  });
}

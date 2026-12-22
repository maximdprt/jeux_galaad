import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {shot} from './shot.mjs';
const b=await chromium.launch({channel:'chrome',args:process.platform==='win32'?['--force_high_performance_gpu','--force-high-performance-gpu','--use-angle=d3d11']:['--enable-unsafe-swiftshader']});
try{
 const p=await b.newPage({viewport:{width:1440,height:900}});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
 await p.goto(new URL('../dist/index.html?qa&rtx',import.meta.url).href);
 await p.waitForFunction(()=>window.__game);
 await p.getByText('Jouer contre des bots',{exact:true}).first().click();
 await p.getByRole('button',{name:'Stand de tir'}).click();
 await p.waitForTimeout(1000);
 await shot(p,'qa/runs/Stand.jpg');
 console.log(await p.evaluate(()=>{
 const g=__game;
 g.renderer.setAnimationLoop(null);
 if(!g.range||g.combatants.length!==4)throw Error('Stand');
 const a=g.local,ds=g.combatants.slice(1);
 const result=ds.map(c=>[c.name,c.body.pos.distanceTo(a.body.pos),g.arena.lineOfSight(a.eye,c.renderPos),c.model.avatar.arms.length,c.renderPos.toArray()]);

 if(!ds.every(c=>c.model.avatar.arms.length===40))throw Error('Rig '+JSON.stringify(result));
 const arm=ds[0].model.avatar.arms[4].bone,initial=arm.quaternion.clone();
 for(let i=0;i<6;i++)g._frame(g.last+16.67);
 if(initial.angleTo(arm.quaternion)<.001)throw Error('No animated motion');
 const tick=(inp={})=>{g._simStep(1/120,{moveX:0,moveY:0,...inp},true);g.time+=1/120;g.projectiles.update(1/120)};
 for(const c of ds){
   if(!g.arena.lineOfSight(a.eye,c.renderPos))throw Error('Blocked '+JSON.stringify(result));
   const dir=c.renderPos.clone().sub(a.eye).normalize();
   g._launch(a,5,a.eye,dir.multiplyScalar(82),0);
   g.fx.update(0);
   if(g.fx.water.drop.mesh.geometry.type!=='LatheGeometry'||!g.fx.water.drop.mesh.count)throw Error('bullet');
   for(let i=0;i<80;i++)tick();
   if(c.health===100)throw Error('Target '+c.name);
   g._kill(c,a.id,5);
   for(let i=0;i<90;i++)tick();
   if(!c.alive||a.kills)throw Error('Respawn');
 }
 const maps=[];
 for(let mapIndex=0;mapIndex<3;mapIndex++){
   g.startSolo({mapIndex,weapon:5,rule:2});
   g.matchState='playing';
   g._globalInput({pingPressed:true});tick();
   if(!g.arena.pin.visible||!g.marker.responder)throw Error('ping');
   let hooks=0;
   for(let i=0;i<2000;i++){
     tick();
     if(g.bots().some(c=>c.body.grapple.state==='attached'))hooks++;
   }
   if(g.arena.pin.visible)throw Error('pin expiration');
   maps.push({hooks,kills:g.combatants.reduce((s,c)=>s+c.kills,0)});
 }
 if(!maps.every(m=>m.hooks))throw Error('No bot grapples '+JSON.stringify(maps));
 return {result,maps,errors:g.errors};
 }));
 assert.deepEqual(errors,[]);
}finally{await b.close()}

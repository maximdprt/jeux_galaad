import {chromium} from 'playwright-core';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const errors=[];
try{
const p=await b.newPage({viewport:{width:1080,height:720}});
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))});
await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
const stop=async()=>{await p.waitForFunction(()=>window.__game);await p.evaluate(()=>__game.renderer.setAnimationLoop(null))};
await stop();
await p.evaluate(()=>{
 const g=__game;
 g.startSolo({weapon:5,hero:0});
 const model=g.combatants[1].model;
 for(let id=0;id<5;id++){
   model.setHero(id);
   if(model.avatar.arms.length!==40)throw Error("Rig "+id+" joints "+model.avatar.arms.length);
   const count=d=>{
     model.avatar.setDistance(d);
     let n=0;
     model.avatar.root.traverse(o=>{if(o.isSkinnedMesh)n+=o.geometry.index.count/3});
     return n;
   };
   const low=count(20),high=count(6);
   if(high<=low||count(12)!==high||count(16)!==low)throw Error('LOD '+id+' '+low+' '+high);
 }
 for(let i=0;i<180;i++)g._adaptResolution(1/30);
 if(!(g.renderScale<1))throw Error('resolution did not drop');
 const before=g.renderScale;
 for(let i=0;i<500;i++)g._adaptResolution(1/75);
 if(g.renderScale<=before||g.post.target.width!==g.renderer.domElement.width)throw Error('resolution recovery');
 for(const id of [5,0,1,2,6,8,10]){
 g.local.weaponType=id;
 g.ui.soloWeapon.set(id);
 const locks=()=>[...g.ui.soloWeapon.skins.querySelectorAll('button')].map(btn=>Number(btn.disabled)).join('');
 if(locks()!=='011')throw Error('initial unlock');
 for(let i=1;i<=15;i++){
   g._creditKill(g.local);g.ui.soloWeapon.refresh();
   if(locks()!==(i<5?'011':i<15?'001':'000'))throw Error('progress '+id+' '+i);
 }
 }
});
await p.reload();await stop();
await p.getByText('Jouer contre des bots',{exact:true}).first().click();
for(const id of [5,0,1,2,6,8,10]){
 for(let n=0;n<3;n++){
 await p.evaluate(([id,n])=>{
 const g=__game;g.ui.soloWeapon.set(id);g.ui.soloWeapon.skins.querySelectorAll('button')[n].click();
 if(g.mode!=='match')g.startSolo({weapon:id,hero:0,mapIndex:0});
 g.matchState='playing';
 const c=g.local;c.weaponType=id;g.viewmodel.setWeapon(id);
 c.body.placeAt(c.body.pos.clone().set(0,.55,2),c.body.up);
 g.view.fwd.set(0,0,-1);g.view.pitch=.1;
 g.combatants.slice(1).forEach((a,i)=>{
 a.brain.think=()=>({moveX:0,moveY:0,fwd:a.fwd,look:a.look});
 a.fwd.set(0,0,1);a.look.copy(a.fwd);a.body.placeAt(a.body.pos.clone().set((i-2)*2,.55,-2),a.body.up);
 if(!a.model.avatar)throw Error('Missing hero');
 });
 g.local.protectT=0;g.viewmodel.switchT=.92;g.qaInput={};
 for(let i=0;i<5;i++)g._frame(g.last+16.67);
 const w=g.viewmodel.weapons[g.viewmodel.shown];
 if(w.mesh.userData.skin!==n)throw Error('Skin '+id+' '+n);
 if(g.errors.length)throw Error(g.errors[0]);
 },[id,n]);
 if(n===0)await p.screenshot({path:tmpdir()+'/gun'+id+'.jpg'});
 }
}
console.log(await p.evaluate(()=>__game.arena.root.children.filter(c=>c.material?.map).map(c=>[c.material.map.image?.width,c.material.type,c.position.y])));
assert.deepEqual(errors,[]);
}finally{await b.close()}

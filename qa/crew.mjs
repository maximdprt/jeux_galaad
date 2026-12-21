import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {shot} from './shot.mjs';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const errors=[];
try{
const p=await b.newPage({viewport:{width:1280,height:800}});
p.on('pageerror',e=>{if(!errors.length)console.log(e.stack);errors.push(e.message)});
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
p.setDefaultTimeout(12000);
await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
await p.waitForFunction(()=>window.__game);
await p.getByText('Jouer contre des bots',{exact:true}).first().click();
await p.locator('.gp-screen--solo [data-diver="3"]').click();
await p.locator('.gp-screen--solo .gp-wcard',{hasText:'Éclipse'}).click();
await p.waitForTimeout(500);
await shot(p,tmpdir()+'/choix.jpg');
const diff=await p.locator('.gp-screen--solo [data-ref="diff"]').boundingBox();
const foot=await p.locator('.gp-screen--solo .gp-foot').boundingBox();
assert.ok(diff.y+diff.height<=foot.y,'Difficulty obscured by footer');
await p.getByText("C'est parti",{exact:true}).first().click();
await p.evaluate(()=>{__game.renderer.setAnimationLoop(null);__game._applySettings({quality:'low'},false)});
assert.deepEqual(await p.evaluate(()=>[__game.local.hero,__game.local.weaponType]),[3,9]);
for(const id of [9,7,8,10]){
console.log(await p.evaluate(id=>{
 const g=__game;
 if(id!==9)g.startSolo({weapon:id,mapIndex:id%3,hero:id%5});
 g.matchState='playing';
 for(let i=0;i<35;i++){
 g.qaInput={fireHeld:i<25};
 g._frame(g.last+32);
 }
 return [id,g.local.ink,g.local.paintPoints,g.errors.slice(0,3)]
},id));
await shot(p,tmpdir()+'/arme'+id+'.jpg');
}
const report=await p.evaluate(()=>{
 const g=__game;
 g.startSolo({weapon:7,mapIndex:0,hero:1});
 g.matchState='playing';
 const c=g.local,b=c.body,origin=b.pos.clone().set(0,.55,27),up=b.up.clone();
 const tick=input=>g._simStep(1/120,{moveX:0,moveY:0,...input},true);
 const foes=g.combatants.filter(a=>a.team!==c.team);
 for(const a of g.combatants.slice(1)){a.alive=false;a.respawnT=10;}
 b.placeAt(origin,up);
 tick({});
 c.special=1;
 const ink=c.ink;
 tick({bombPressed:true,specialPressed:true});
 for(const id of [3,4])g.netRemoteShot(c.id,id,origin,up,0);
 if(c.ink!==ink||g.projectiles.list.length||g.projectiles.wells.length||document.querySelector('.gp-special,.gp-bomb,[data-touch="bomb"],[data-touch="special"]'))throw Error('Retired action still active');
 if([...document.querySelectorAll('.gp-lineup img')].some(im=>!im.naturalWidth))throw Error('Missing crew portrait');

 c.health=50;c.lastHitT=g.time;
 tick({swimHeld:true});
 if(c.health!==50)throw Error('Healing during damage cooldown');
 c.lastHitT=g.time-1.5;
 tick({swimHeld:true});
 const healed=c.health;
 c.hero=2;c.protectT=0;
 g._applyDamage(c,20,null,0);
 const damage=healed-c.health;
 b.hero=3;
 for(let i=0;i<80;i++)tick({jumpHeld:true,jumpPressed:[0,28,58].includes(i)});
 const triple=b.extraUsed;
 c.hero=4;c.ink=.1;c.special=0;g._creditKill(c);
 const reward=c.ink;
 const pos=origin.clone().setY(.95);
 const aim=origin.clone().set(0,0,1);
 g._launch(c,7,pos.clone().setZ(g.arena.nav.H/2-5),aim.clone().multiplyScalar(43),0); // 5 m avant le mur du fond
 for(let i=0;i<17;i++)g.projectiles.update(1/120);
 const bounced=g.projectiles.list[0]?.vel.z<0;
 g.projectiles.clear();
 g._launch(c,10,pos,aim.clone().multiplyScalar(51),0);
 const burst=g.projectiles.list.length;
 g.projectiles.clear();
 for(let i=0;i<2;i++){
   const a=foes[i];a.alive=true;a.health=100;a.protectT=0;
   a.renderPos.copy(pos).addScaledVector(aim,2);a.renderPos.x=3*i;
   a.body.pos.copy(a.renderPos);
 }
 g._launch(c,8,pos,aim.clone().multiplyScalar(39),0);
 for(let i=0;i<8;i++)g.projectiles.update(1/120);
 const chain=foes.slice(0,2).map(a=>a.health);
 g.projectiles.clear();
 foes[0].alive=false;foes[1].renderPos.set(2,.95,20);
 g._launch(c,9,pos,aim.clone().multiplyScalar(-39),1);
 g.projectiles.update(1/60);
 return {healed,damage,triple,reward,bounced,burst,chain,curved:g.projectiles.list[0].vel.x>0,errors:g.errors};
});
console.log(report);
assert.ok(report.healed>50.4&&Math.abs(report.damage-16.4*.64)<.01&&report.triple&&report.reward>.44);
assert.ok(report.bounced&&report.burst===3&&report.chain.every(h=>h<100)&&report.curved);
assert.deepEqual(report.errors,[]);
assert.deepEqual(errors,[]);
}finally{await b.close()}

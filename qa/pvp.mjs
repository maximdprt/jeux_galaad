import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {shot} from './shot.mjs';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const errors=[];
try{
 const p=await b.newPage({viewport:{width:1280,height:800}});
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
 await p.waitForFunction(()=>window.__game);
 await p.getByText('Jouer contre des bots',{exact:true}).first().click();
 await p.locator('.gp-screen--solo .gp-rule label').nth(2).click();
 await shot(p,tmpdir()+'/pvp-menu.jpg');
 await p.getByText("C'est parti",{exact:true}).first().click();
 await p.evaluate(()=>{__game.renderer.setAnimationLoop(null);__game._applySettings({quality:'low'},false)});
 const result=await p.evaluate(()=>{
   const g=__game;
   const check=(v,m)=>{if(!v)throw Error(m)};
   const start=(rule,mapIndex=rule)=>{g.startSolo({rule,mapIndex,weapon:7});g.matchState='playing'};
   check(g.pvp.rule===2,'menu');
   g.matchState='playing';
   const enemy=g.combatants.find(a=>a.team===2);
   for(const c of [enemy,g.local]){c.renderPos.set(0,.55,0);c.protectT=0;}
   g._checkWin(2);check(g.pvp.zone===3&&g.pvp.score[0]===0,'contested');
   enemy.renderPos.y=7;g._checkWin(99);check(g.pvp.score[0]===99,'capture');
   g._checkWin(1);check(g.matchState==='results','capture win');
   start(1);g.local.kills=99;g.timeLeft=0;g._checkWin();check(g.matchState==='playing','first 100');
   g._kill(g.combatants.find(a=>a.team===2),g.local.id,7);check(g.matchState==='results','100 win');
   start(0);
   const tick=(inp={})=>{g._simStep(1/120,{moveX:0,moveY:0,...inp},true);g.time+=1/120;g.projectiles.update(1/120)};
   for(let i=1;i<=3;i++){
     g._kill(g.local,null,-1);g.local.respawnT=.001;tick();
     check(g.local.alive===(i<3),'life '+i);
   }
   for(const a of g.combatants.filter(a=>a.team===1&&a.alive)){a.deaths=2;g._kill(a,null,-1)}
   check(g.matchState==='results','survival win');
   const maps=[];
   for(let map=0;map<3;map++){
     start(2,map);
     const body=g.local.body;
     const lift=g.arena.pads.find(p=>p.high);
     body.placeAt(lift.pos.clone().setY(.55),body.up);
     for(let i=0;i<214;i++)tick();
     check(lift.target.y>=8&&body.pos.y>lift.target.y&&body.grounded,'upper gallery '+map+' '+body.pos.toArray());
     body.padLock=false;
     const pad=g.arena.pads.find(p=>p.upper);
     body.placeAt(pad.pos.clone().setY(.55),body.up);
     for(let i=0;i<200;i++)tick();
     const top=body.pos.y;
     check(top>5&&body.grounded,'upper floor '+map+' '+body.pos.toArray());
     body.placeAt(pad.pos.clone().setY(.55).setZ(2),body.up);tick();
     check(body.pos.y<1&&body.grounded,'lower floor');
     let inside=0;
     for(let j=0;j<1800;j++){tick();if(j%12===0){g._checkWin(.1);if(g.pvp.zone)inside++;}}
     maps.push([map,top,inside,g.combatants.reduce((s,c)=>s+c.kills,0)]);
     check(inside>0,'bots ignored the zone');
   }
   g._frame(g.last+25);
   return {maps,errors:g.errors};
 });
 console.log(result);assert.deepEqual(errors,[]);assert.deepEqual(result.errors,[]);
 await shot(p,tmpdir()+'/pvp-game.jpg');
}finally{await b.close()}

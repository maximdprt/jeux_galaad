import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import os from 'node:os';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const name=process.argv[2]||'Matchs-RTX';
const hardware=[],errors=[],matches=[];
function counters(){
 const cores=os.cpus();
 let idle=0,total=0;
 for(const core of cores){
   idle+=core.times.idle;
   for(const v of Object.values(core.times))total+=v;
 }
 return {idle,total};
}
const b=await chromium.launchPersistentContext(process.env.GRAVI_TEST_PROFILE||'',{
 viewport:null,headless:false,channel:'chrome',args:['--force_high_performance_gpu','--force-high-performance-gpu','--use-angle=d3d11','--disable-features=SkiaGraphite','--kiosk','--start-maximized','--mute-audio']
});
const telemetry=spawn('nvidia-smi',['--query-gpu=utilization.gpu,memory.used,temperature.gpu','--format=csv,noheader,nounits','-l','2'],{windowsHide:true});
telemetry.on('error',err=>console.warn(err.message));
let prev=counters(),current=-1;
createInterface({input:telemetry.stdout}).on('line',line=>{
 const [gpu,vram,temp]=line.split(',').map(Number),cpu=counters();
 if(current>=0&&cpu.total>prev.total)hardware.push({map:current,cpu:Math.round(100*(1-(cpu.idle-prev.idle)/(cpu.total-prev.total))),gpu,vram,temp});
 prev=cpu;
});
try{
 const p=b.pages()[0];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250));if(m.text().startsWith('Survie'))console.log(m.text())});
 await p.addInitScript(()=>{let seed=846;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)});
 const before=Date.now();
 await p.goto(new URL('../dist/index.html?qa&rtx',import.meta.url).href);
 await p.waitForFunction(()=>window.__game,undefined,{timeout:60000});
 const boot=Date.now()-before;
 // Chrome kiosk fills the display without the page fullscreen API.
 await p.waitForTimeout(600);
 const screen=await p.evaluate(()=>[innerWidth,innerHeight,window.screen.width,window.screen.height,devicePixelRatio,__game.gpu]);
 console.log({boot,screen});
 assert.equal(screen[5],'RTX 5070 Ti');
 assert.equal(screen[0],screen[2]);assert.equal(screen[1],screen[3]);
 for(const index of process.argv.length>3?process.argv.slice(3).map(Number):[0,1,2]){
   current=index;
   const result=await p.evaluate(async index=>{
     const g=__game;
     const longTasks=[];
     const observer=new PerformanceObserver(entries=>{
       for(const entry of entries.getEntries())longTasks.push([Math.round(entry.startTime-begin),Math.round(entry.duration)]);
     });
     observer.observe({type:'longtask'});
     const begin=performance.now();
     g.startSolo({mapIndex:index,weapon:5,rule:0,hero:0,difficulty:1});
     const me=g.local,Brain=g.bots()[0].brain.constructor;
     me.botIndex=10;
     const auto=new Brain(me,g,1);
     const teams=[1,2].map(n=>g.combatants.filter(c=>c.team===n).length);
     const stalls=[],samples=[],intro=[],combat=[],shots=[0,0];
     let previous=begin,playing=null,lastAction=-1000,think=-100,log=0,lastSpawn=0;
     const old=g._launch;
     g._launch=function(c,...args){shots[+c.isBot]++;lastAction=performance.now();return old.call(this,c,...args)};
     let scaleMin=1;
     const aim=me.look.clone();
     // Drive the local player through movement and shooting inputs only.
     function drive(t){
       if(!me.alive){g.qaInput={};lastSpawn=me.deaths;return}
       if(t-think<32)return;
       think=t;
       if(lastSpawn){auto.reset();lastSpawn=0}
       const cmd=auto.think(1/30);
       let enemy=null,distance=34;
       for(const c of g.combatants){
         if(!c.alive||c.team===me.team||c.protectT>0)continue;
         const d=me.eye.distanceTo(c.renderPos);
         if(d<distance&&g.arena.lineOfSight(me.eye,c.renderPos)){enemy=c;distance=d}
       }
       if(enemy){
         aim.subVectors(enemy.renderPos,me.eye).addScaledVector(enemy.body.vel,distance/95);
         aim.y+=.045+distance*distance*.00016;aim.normalize();
       }else aim.copy(cmd.look);
       g.view.fwd.copy(aim).setY(0).normalize();
       g.view.pitch=Math.asin(Math.max(-1,Math.min(1,aim.y)));
       const right=me.look.clone().crossVectors(g.view.fwd,me.body.up);
       g.qaInput={moveX:cmd.fwd.dot(right)*cmd.moveY,moveY:cmd.fwd.dot(g.view.fwd)*cmd.moveY,
         fireHeld:!!enemy,swimHeld:!enemy&&cmd.swimHeld,jumpPressed:cmd.jumpPressed,
         jumpHeld:cmd.jumpHeld,dashPressed:cmd.dashPressed};
     }
     await new Promise((resolve,reject)=>{
       const step=t=>{
         if(document.hidden||g.paused||innerWidth!==window.screen.width||innerHeight!==window.screen.height)return reject(Error('Lost fullscreen'));
         const ms=t-previous;previous=t;
         if(playing!==null){
           samples.push(ms);
           if(ms>33.4)stalls.push({at:Math.round(t-playing),ms:+ms.toFixed(1),shots:[...shots],
             score:[...g.pvp.score],programs:g.renderer.info.programs.length});
           if(t-lastAction<400)combat.push(ms);
           scaleMin=Math.min(scaleMin,g.renderScale??1);
         }else if(ms>0)intro.push(ms);
         if(g.matchState==='results')return resolve();
         if(g.matchState==='playing'){
           playing??=t;
           drive(t);
           if(t-log>15000){console.log('Survie '+index+' '+Math.round((t-playing)/1000)+'s '+g.pvp.score);log=t}
           if(t-playing>360000)return reject(Error('Match timeout '+g.pvp.score));
         }
         requestAnimationFrame(step);
       };
       requestAnimationFrame(step);
     });
     observer.disconnect();g._launch=old;g.qaInput=null;
     function stats(a){
       if(!a.length)return null;
       const total=a.reduce((s,n)=>s+n,0);
       a.sort((x,y)=>x-y);
       const q=f=>+a[Math.floor(f*(a.length-1))].toFixed(2);
       return {frames:a.length,fps:+(a.length*1000/total).toFixed(1),median:q(.5),p99:q(.99),max:q(1),over33:a.filter(x=>x>33.4).length};
     }
     return {index,longTasks,stalls,teams,shots,seconds:+((previous-playing)/1000).toFixed(2),launch:Math.round(playing-begin),score:g.pvp.score,
       kills:me.kills,deaths:me.deaths,scaleMin,buffer:[g.renderer.domElement.width,g.renderer.domElement.height],
       countdown:stats(intro),opening:stats(samples.slice(0,600)),all:stats(samples),combat:stats(combat),errors:g.errors};
   },index);
   current=-1;
   console.log(result);matches.push(result);
   await writeFile('atelier/'+name+'.json',JSON.stringify({boot,screen,cpu:os.cpus()[0].model,matches,errors,hardware},null,2));
   assert.deepEqual(result.teams,[5,5]);assert.ok(result.score.includes(0));assert.deepEqual(result.errors,[]);
   assert.deepEqual(errors,[]);
 }
}finally{telemetry.kill();await b.close()}

import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const tag=process.argv[2]||'test';
const b=await chromium.launchPersistentContext(process.env.GRAVI_TEST_PROFILE||'',{viewport:null,channel:'chrome',headless:false,args:['--force_high_performance_gpu','--force-high-performance-gpu','--use-angle=d3d11','--kiosk','--start-maximized','--mute-audio']});
const report={errors:[],maps:[]};
try{
 const p=b.pages()[0];
 p.on('pageerror',e=>report.errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,200))});
 await p.addInitScript(()=>{let seed=846;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)});
 await p.goto(new URL('../dist/index.html?qa&rtx',import.meta.url).href);
 await p.waitForFunction(()=>window.__game);
 await p.evaluate(()=>document.documentElement.requestFullscreen());
 await p.waitForTimeout(800);
 report.screen=await p.evaluate(()=>{
 const g=__game,gl=g.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
 return [!!document.fullscreenElement,innerWidth,innerHeight,screen.width,screen.height,devicePixelRatio,e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL)];
 });
 console.log(report.screen);
 if(tag.startsWith('rtx-')&&!/RTX 5070 Ti/.test(report.screen.at(-1)))throw Error('wrong GPU');
 if(Math.abs(report.screen[1]-report.screen[3])>1||Math.abs(report.screen[2]-report.screen[4])>1)throw Error('wrong viewport');
 if(tag==='probe')process.exitCode=0;
 for(const mapIndex of (tag==="probe"?[]:process.argv[3]?[2,1,0]:[0,1,2])){
 const row=await p.evaluate(async mapIndex=>{
 const g=__game,r=g.renderer;
 g.renderScale=1;g.sampleSeconds=g.sampleFrames=g.fastWindows=0;g._resize();
 let seed=846;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const launch=performance.now();
 g.startSolo({mapIndex,weapon:5,rule:1});
 await new Promise(resolve=>{function tick(){if(g.matchState==='playing')resolve();else requestAnimationFrame(tick)}tick()});
 const ready=Math.round(performance.now()-launch);
 const shots=[0,0],old=g._launch;
 g._launch=function(c,...args){shots[+c.isBot]++;return old.call(this,c,...args)};
 const stages=[],cpu=[],calls=[],tris=[];
 r.info.autoReset=false;
 const frame=g._frame;
 g._frame=function(t){
 const start=performance.now();r.info.reset();frame.call(this,t);
 cpu.push(performance.now()-start);calls.push(r.info.render.calls);tris.push(r.info.render.triangles);
 };
 for(let wave=0;wave<4;wave++){
 const count=[0,0,0];
 for(const c of g.combatants){
 if(!c.alive)g._spawn(c);
 const x=(count[c.team]++-2)*1.3;
 c.body.placeAt(c.body.pos.clone().set(x,.55,c.team===1?4:-4),c.body.up);
 c.protectT=0;
 }
 const times=[];let last;const begin=performance.now();
 await new Promise((resolve,reject)=>{
 const step=t=>{
 if(document.hidden||!document.fullscreenElement||g.paused)return reject(Error('fullscreen lost or paused'));
 if(last)times.push(t-last);last=t;
 const a=g.local,enemy=g.combatants.filter(c=>c.team!==a.team&&c.alive).sort((u,v)=>u.body.pos.distanceToSquared(a.body.pos)-v.body.pos.distanceToSquared(a.body.pos))[0];
 if(enemy){g.view.fwd.subVectors(enemy.body.pos,a.body.pos);g.view.fwd.y=0;g.view.fwd.normalize();g.view.pitch=-.04}
 g.qaInput={fireHeld:true,moveX:Math.sin(t*.004),moveY:0};
 if(t-begin<4000)requestAnimationFrame(step);else resolve();
 };
 requestAnimationFrame(step);
 });
 stages.push(times);
 if(!wave){cpu.length=calls.length=tris.length=0;shots.fill(0)}
 }
 g._frame=frame;g._launch=old;r.info.autoReset=true;
 const dt=stages.slice(1).flat().sort((a,b)=>a-b);
 const avg=a=>+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2);
 return {mapIndex,ready,cpuMax:Math.round(Math.max(...cpu)),medianMs:+dt[dt.length>>1].toFixed(2),players:countTeams(),shots,fps:+(1000*dt.length/dt.reduce((a,b)=>a+b,0)).toFixed(1),p99ms:+dt[Math.floor(.99*dt.length)].toFixed(2),worst:Math.round(dt.at(-1)),long:dt.filter(x=>x>33.4).length,firstWorst:Math.round(Math.max(...stages[0])),cpu:avg(cpu),calls:avg(calls),tris:avg(tris),buffer:[r.domElement.width,r.domElement.height],errors:g.errors};
 function countTeams(){return [1,2].map(n=>g.combatants.filter(c=>c.team===n).length)}
 },mapIndex);
 console.log(row);report.maps.push(row);
 await writeFile('atelier/'+tag+'.json',JSON.stringify(report,null,2));
 }
}finally{await b.close()}

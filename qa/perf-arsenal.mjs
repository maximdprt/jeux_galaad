import {createServer} from 'vite';
import {chromium} from 'playwright-core';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 for(const url of [new URL('../dist/index.html?qa&ancien',import.meta.url).href,new URL('../dist/index.html?qa',import.meta.url).href,new URL('../dist/index.html?qa&ancien',import.meta.url).href,new URL('../dist/index.html?qa',import.meta.url).href]){
 const p=await browser.newPage({viewport:{width:960,height:540}});
 p.on('pageerror',e=>console.error(e.message));
 await p.addInitScript(()=>{let seed=846; Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)});
 await p.goto(url);
 await p.waitForFunction(()=>window.__game);
 console.log(url.includes('ancien')?'ANCIEN':'ARSENAL',await p.evaluate(()=>{
 const g=window.__game,r=g.renderer;
 r.setAnimationLoop(null);r.info.autoReset=false;
 function frame(){r.info.reset();g._frame(g.last+16.67)}
 frame();frame();
 const menu=r.info.render.calls;
 let seed=846; Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 g.startSolo({mapIndex:0,weapon:5});g.matchState='playing';
 g.local.body.placeAt(g.local.body.pos.clone().set(0,.55,10),g.local.body.up);
 g.view.fwd.set(0,0,-1);
 g.qaInput={fireHeld:true};
 seed=42;for(let i=0;i<15;i++)frame();
 const result={menu};
 for(const q of ['high','low']){
 g._applySettings({quality:q},false);
 frame();frame();
 const gl=r.getContext();
 const read=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
 read();let calls=0,tris=0,start=performance.now();
 for(let i=0;i<90;i++){frame();calls+=r.info.render.calls;tris+=r.info.render.triangles}
 read();
 result[q]={ms:(performance.now()-start)/90,calls:calls/90,triangles:tris/90};
 }
 return {...result,bots:g.combatants.length,errors:g.errors};
 }));
 await p.close();
 }
} finally {await browser.close();await server.close()}

// Dix parties à la suite dans le même onglet : la mémoire (objets JS, géométries, textures, programmes, contextes) ne doit pas grimper.
import {chromium} from 'playwright-core';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--js-flags=--expose-gc','--enable-precise-memory-info']});
const p=await b.newPage({viewport:{width:480,height:270}});p.setDefaultTimeout(200000);p.on('crash',()=>console.log('ONGLET MORT'));p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(process.env.URL||new URL('../dist/index.html?qa',import.meta.url).href);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
for(let i=0;i<10;i++)console.log(JSON.stringify(await p.evaluate(i=>{const g=__game,t=performance.now();g.startSolo({mapIndex:i%3,rule:1,weapon:[5,15,2][i%3],hero:i%5});g.renderer.setAnimationLoop(null);g.matchState='playing';const t1=performance.now()-t;for(let k=0;k<30;k++){g.qaInput={fireHeld:true};g._frame(g.last+16.7);}
 window.gc?.();let n=0;g.scene.traverse(()=>n++);const m=g.renderer.info;return {i,demarrage:t1|0,mo:performance.memory.usedJSHeapSize/1e6|0,geo:m.memory.geometries,tex:m.memory.textures,prog:m.programs.length,objets:n,src:g.fx.sources?.length};},i)));
await b.close();

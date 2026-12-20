import { chromium } from 'playwright-core';
const [url,out]=process.argv.slice(2);
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1500,height:2100}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.goto(url);await p.waitForFunction(()=>window.__DONE__,null,{timeout:90000}).catch(()=>{});
console.log(JSON.stringify(await p.evaluate(()=>window.__STATS__)),errs);
await p.locator('canvas').screenshot({path:out});await b.close();

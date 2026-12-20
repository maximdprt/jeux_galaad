import {createServer} from 'vite';
import {chromium} from 'playwright-core';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const p=await browser.newPage({viewport:{width:1250,height:840}});
 p.on('pageerror',e=>console.error(e.message));
 await p.goto(new URL('../atelier/Visionneuse.html',import.meta.url).href);
 await p.waitForSelector('body[data-ready=true]');
 console.log(await p.locator('a').evaluateAll(as=>as.map(a=>[a.download,a.href.length])));
 await p.screenshot({path:'atelier/Apercu.png',fullPage:true});
} finally {await browser.close();await server.close()}

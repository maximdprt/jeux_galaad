import {chromium} from 'playwright-core';
import {tmpdir} from 'node:os';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const p=await b.newPage({viewport:{width:1080,height:720}});
 p.on('pageerror',e=>console.log(e.message));
 await p.goto(new URL('./Visionneuse.html',import.meta.url).href);
 await p.waitForSelector('body[data-ready=true]',{timeout:10000});
 await p.locator('#pause').click();
 await p.screenshot({path:tmpdir()+'/arsenal.jpg'});
 for(let i=0;i<7;i++){
  await p.locator('nav:first-child button').nth(i).click();
  for(let n=0;n<3;n++)await p.locator('#variants button').nth(n).click()
 }
}finally{await b.close()}

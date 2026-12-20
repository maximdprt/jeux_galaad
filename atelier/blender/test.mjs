import {chromium} from 'playwright-core';
import {tmpdir} from 'node:os';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const p=await b.newPage({viewport:{width:840,height:600}});
 p.on('pageerror',e=>console.log(e.message));
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))});
 await p.goto(new URL('./Visionneuse.html',import.meta.url).href);
 await p.waitForSelector('body[data-ready=true]',{timeout:15000});
 for(const name of ['Volt','Perle','Atlas','Nimbus','Raja']){
  await p.getByText(name,{exact:true}).last().click();
  await p.waitForTimeout(300);
  console.log(await p.locator('h1').innerText());
  await p.screenshot({path:tmpdir()+'/view'+name+'.jpg'});
 }
 await p.locator('#pause').click();await p.locator('#reset').click();
}finally{await b.close()}

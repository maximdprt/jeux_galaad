import {chromium} from 'playwright-core';import fs from 'node:fs';
const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage({viewport:{width:1200,height:950}});await p.goto(new URL('../Claude-Eau/CHOISIR.html',import.meta.url).href);
await p.evaluate(()=>Promise.all([...document.images].map(x=>x.decode())));
await p.locator('section').last().screenshot({path:'Claude-Eau/Tirs.jpg',quality:94});
await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'Claude-Eau/Choix.jpg',clip:{x:0,y:0,width:1200,height:920}});
for(const folder of ['Shift','Tirs'])for(const f of fs.readdirSync('Claude-Eau/'+folder).filter(f=>f.endsWith('.svg'))){
await p.goto(new URL('../Claude-Eau/'+folder+'/'+f,import.meta.url).href);
await p.locator('svg').screenshot({path:'Claude-Eau/'+folder+'/'+f.replace('.svg','.png')})
}
}finally{await b.close()}
// Rythme Survie (cycle 2) : première mort du joueur, durée du match, caméra spectateur sur un allié.
import {chromium} from 'playwright-core';
const t1=Date.now();const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:640,height:360}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto(new URL('../../dist/index.html?qa&quality=low',import.meta.url).href);
await p.waitForFunction(()=>window.__game);
const only=process.argv[2];const res=await p.evaluate((SLICE)=>{
  const out=[];
  for(const [map,diff] of [[0,0],[1,0],[2,0]].slice(...SLICE)){
    const g=__game;__QA__.seed(7+map);
    g.startSolo({rule:0,mapIndex:map,weapon:5,hero:0,difficulty:diff});
    g.renderer.setAnimationLoop(null);g.render=()=>{};g.renderer.render=()=>{};
    let firstDeath=null,end=null,spectAlly=null;const t0=g.time;
    for(let i=0;i<9000;i++){
      g.qaInput={fireHeld:true,moveY:i%240<120?1:0,moveX:Math.sin(i/50)};
      g._frame(g.last+33);
      if(firstDeath===null&&g.local.deaths>0)firstDeath=+(g.time-t0).toFixed(1);
      if(g.local.deaths>=3&&spectAlly===null&&g.spectate?.target){spectAlly=g.spectate.target.team===g.local.team;}
      if(g.matchState==='results'){end=+(g.time-t0).toFixed(1);break;}
    }
    out.push({map,firstDeath,end,deaths:g.local.deaths,kills:g.local.kills,spectAlly,errors:g.errors.length});
  }
  return out;
},only?[+only,+only+1]:[0,3]);
console.log(JSON.stringify(res),errs,Math.round((Date.now()-t1)/1000)+' s');await b.close();

// Mobile : les boutons tactiles doivent être là dès le PREMIER match lancé au doigt depuis le menu.
// Sortie 1 si le bug est présent, 0 sinon.
import {chromium} from 'playwright-core';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const fails=[];
const etat=(p)=>p.evaluate(()=>{
  const root=document.querySelector('.gpui');
  const btns=[...document.querySelectorAll('.gp-tb')].map(e=>{const r=e.getBoundingClientRect();return{n:e.dataset.touch,w:Math.round(r.width),h:Math.round(r.height)}});
  return{isTouch:root.classList.contains('is-touch'),inputTouch:__game.input.isTouch,visibles:btns.filter(x=>x.w>0&&x.h>0).length,total:btns.length,mode:__game.mode,screen:__game.ui.currentScreen};
});
const attendMatch=(p)=>p.waitForFunction(()=>window.__game&&__game.mode==='match'&&__game.ui.currentScreen==='none',null,{timeout:60000});
try{
  // A. tout au doigt depuis le menu
  const ctx=await b.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  const p=await ctx.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../../dist/index.html?qa&quality=low',import.meta.url).href);
  await p.waitForFunction(()=>window.__game&&__game.mode==='title',null,{timeout:60000});
  let s=await etat(p);
  console.log('A avant tout toucher:',JSON.stringify(s));
  if(s.isTouch)fails.push('A: mode tactile actif avant tout toucher');
  await p.getByText('Jouer contre des bots',{exact:true}).first().tap();
  s=await etat(p);
  console.log('A après un toucher dans le menu:',JSON.stringify(s));
  if(!s.isTouch)fails.push('A: un toucher dans le menu n\'active pas le mode tactile');
  await p.getByText("C'est parti",{exact:true}).first().tap();
  await attendMatch(p);
  await p.waitForTimeout(300);
  s=await etat(p);
  console.log('A premier match:',JSON.stringify(s));
  if(!s.isTouch||s.visibles!==s.total||!s.total)fails.push(`A: premier match lancé au doigt sans boutons tactiles (${s.visibles}/${s.total} visibles, is-touch=${s.isTouch})`);
  if(errors.length)fails.push('A erreurs page: '+errors.join(' | '));
  await ctx.close();

  // B. match lancé sans toucher (autostart), puis premier toucher du canvas en cours de match
  const ctx2=await b.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  const q=await ctx2.newPage();
  await q.goto(new URL('../../dist/index.html?qa&autostart&quality=low',import.meta.url).href);
  await attendMatch(q);
  s=await etat(q);
  console.log('B match sans toucher:',JSON.stringify(s));
  await q.touchscreen.tap(293,300);
  await q.waitForTimeout(300);
  s=await etat(q);
  console.log('B après toucher du canvas en match:',JSON.stringify(s));
  if(!s.isTouch||s.visibles!==s.total||!s.total)fails.push(`B: toucher le canvas en cours de match n'affiche pas les boutons (${s.visibles}/${s.total}, is-touch=${s.isTouch})`);
  await ctx2.close();

  // C. à la souris, pas de mode tactile
  const r=await b.newPage({viewport:{width:1280,height:720}});
  await r.goto(new URL('../../dist/index.html?qa&quality=low',import.meta.url).href);
  await r.waitForFunction(()=>window.__game&&__game.mode==='title',null,{timeout:60000});
  await r.getByText('Jouer contre des bots',{exact:true}).first().click();
  await r.getByText("C'est parti",{exact:true}).first().click();
  await attendMatch(r);
  s=await etat(r);
  console.log('C souris:',JSON.stringify(s));
  if(s.isTouch||s.visibles)fails.push('C: mode tactile actif à la souris');
}catch(e){fails.push('exception: '+e.message)}finally{await b.close()}
if(fails.length){console.log('VERDICT tactile-premier-match: ÉCHEC — '+fails.join(' ; '));process.exit(1)}
console.log('VERDICT tactile-premier-match: RÉUSSI — boutons tactiles présents dès le premier match et après un toucher en cours de match');

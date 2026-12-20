// Problème 2 : en mode tactile il faut un bouton pause visible, et la pause ne doit pas parler de la touche Échap.
import {launch,open,match,fns,shot,verdict} from './ui-lib.mjs';
const b=await launch();const bugs=[];
try{
for(const view of ['portrait','paysage']){
  const p=await open(b,view,{touch:true});
  await fns(p);
  await match(p,{freeze:false});
  const vp=p.viewportSize();
  await p.touchscreen.tap(vp.width*0.25,vp.height*0.6); // premier toucher sur le jeu
  await p.waitForTimeout(700);
  let touch=await p.evaluate(()=>window.__game.ui.root.classList.contains('is-touch'));
  if(!touch){bugs.push(`[${view}] après un toucher sur le jeu, le HUD n'est pas en mode tactile (1er match)`);await p.evaluate(()=>window.__game.ui.setTouchMode(true));}
  await p.waitForTimeout(300);
  const btn=await p.evaluate(()=>{
    const c=[...document.querySelectorAll('.gp-hud button')].filter(e=>/pause|menu/i.test((e.getAttribute('aria-label')||'')+' '+e.textContent)&&window.__vis(e));
    if(!c.length)return null; const e=c[0],r=window.__vis(e); e.id=e.id||'qa-pause';
    const autres=['.gp-top','.gp-vitals','.gp-joy','.gp-tb--fire','.gp-tb--swim','.gp-tb--jump','.gp-tb--dash','.gp-tb--grapple'].filter(s=>window.__hit(r,window.__vis(document.querySelector(s)),1));
    return {id:e.id,r,autres,pe:getComputedStyle(e).pointerEvents};
  });
  await shot(p,'p2-match-tactile-'+view);
  if(!btn)bugs.push(`[${view}] aucun bouton pause visible en mode tactile`);
  else{
    console.log(`[${view}] bouton pause`,JSON.stringify(btn));
    if(btn.r.r-btn.r.l<40||btn.r.b-btn.r.t<40)bugs.push(`[${view}] bouton pause trop petit pour le doigt (${btn.r.r-btn.r.l}x${btn.r.b-btn.r.t})`);
    if(btn.autres.length)bugs.push(`[${view}] le bouton pause recouvre ${btn.autres.join(', ')}`);
    await p.touchscreen.tap((btn.r.l+btn.r.r)/2,(btn.r.t+btn.r.b)/2);
    const ok=await p.waitForFunction(()=>window.__game.ui.currentScreen==='pause',null,{timeout:5000}).then(()=>true,()=>false);
    if(!ok)bugs.push(`[${view}] toucher le bouton pause n'ouvre pas la pause`);
  }
  if(await p.evaluate(()=>window.__game.ui.currentScreen)!=='pause')await p.evaluate(()=>window.__game._openPause());
  await p.waitForTimeout(500);
  const hint=await p.evaluate(()=>{const e=document.querySelector('.gp-screen--pause .gp-pause__hint');return e&&getComputedStyle(e).display!=='none'?e.innerText.replace(/\s+/g,' ').trim():''});
  const paused=await p.evaluate(()=>window.__game.paused);
  console.log(`[${view}] indice de pause: « ${hint} » (jeu en pause: ${paused})`);
  await shot(p,'p2-pause-tactile-'+view);
  if(/Échap/i.test(hint))bugs.push(`[${view}] la pause dit « ${hint} » sur un appareil tactile`);
  if(!/Touche.*Reprendre/i.test(hint))bugs.push(`[${view}] la pause ne dit pas « Touche Reprendre » (lu : « ${hint} »)`);
  // Reprendre et Quitter restent touchables
  const rb=await p.locator('.gp-screen--pause button',{hasText:'Reprendre'}).boundingBox();
  await p.touchscreen.tap(rb.x+rb.width/2,rb.y+rb.height/2);
  const back=await p.waitForFunction(()=>window.__game.ui.currentScreen==='none'&&!window.__game.paused,null,{timeout:5000}).then(()=>true,()=>false);
  if(!back)bugs.push(`[${view}] toucher « Reprendre » ne reprend pas la partie`);
  await p.context().close();
}
// Ordinateur : pas de bouton pause tactile, l'indice clavier reste
{
  const p=await open(b,'desktop');await fns(p);await match(p);
  const n=await p.evaluate(()=>[...document.querySelectorAll('.gp-hud button')].filter(e=>/pause/i.test(e.getAttribute('aria-label')||'')&&window.__vis(e)).length);
  if(n)bugs.push('[desktop] le bouton pause tactile est visible au clavier/souris');
  await p.evaluate(()=>window.__game._openPause());await p.waitForTimeout(400);
  const hint=await p.evaluate(()=>{const e=document.querySelector('.gp-screen--pause .gp-pause__hint');return e&&getComputedStyle(e).display!=='none'?e.innerText.replace(/\s+/g,' ').trim():''});
  console.log('[desktop] indice de pause: « '+hint+' »');
  if(!/Échap/.test(hint))bugs.push('[desktop] l\'indice « Échap pour reprendre » a disparu au clavier (lu : « '+hint+' »)');
  await p.context().close();
}
}finally{await b.close();}
process.exit(verdict('ui-pause-tactile',bugs));

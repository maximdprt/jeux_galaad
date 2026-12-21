// Problème 6 : rappel des commandes en début de match (8 s, masqué en tactile) + ligne « comment gagner des points » sous les skins.
import {launch,open,match,fns,shot,verdict} from './ui-lib.mjs';
const MOTS=['tirer','sauter','mouvement','grappin','scores','pause'];
const b=await launch();const bugs=[];
const rappel=(p)=>p.evaluate((MOTS)=>{
  const c=[...document.querySelectorAll('.gp-hud *')].filter(e=>{const t=e.textContent.toLowerCase();return MOTS.every(m=>t.includes(m))&&!e.closest('.gp-sb')});
  const e=c[c.length-1]; if(!e)return {existe:false};
  const r=window.__vis(e),op=+getComputedStyle(e).opacity;
  const autres=['.gp-top','.gp-vitals','.gp-kit','.gp-xh','.gp-tank','.gp-tl','.gp-kf'].filter(s=>window.__hit(r,window.__vis(document.querySelector(s)),1));
  return {existe:true,visible:!!r&&op>0.5,r,op,txt:e.innerText.replace(/\s+/g,' ').trim(),autres,dehors:r?(r.l<0||r.t<0||r.r>innerWidth||r.b>innerHeight):false};
},MOTS);
try{
for(const view of ['desktop','petit']){
  const p=await open(b,view);await fns(p);
  const t0=Date.now();
  await match(p,{freeze:false});
  await p.waitForTimeout(1500);
  const a=await rappel(p);
  console.log(`[${view}] rappel à ${((Date.now()-t0)/1000).toFixed(1)} s :`,JSON.stringify(a));
  await shot(p,'p6-rappel-'+view);
  if(/nage|dash|encre/i.test(a.txt||''))bugs.push(`[${view}] le rappel parle encore d'une action retirée : ${a.txt}`);
  if(!a.existe||!a.visible)bugs.push(`[${view}] aucun rappel des commandes visible au début du match`);
  else{
    if(a.autres.length)bugs.push(`[${view}] le rappel recouvre ${a.autres.join(', ')}`);
    if(a.dehors)bugs.push(`[${view}] le rappel sort de l'écran`);
    await p.waitForTimeout(Math.max(0,10500-(Date.now()-t0)));
    const z=await rappel(p);
    console.log(`[${view}] rappel à ${((Date.now()-t0)/1000).toFixed(1)} s : visible=${z.visible} opacité=${z.op}`);
    if(z.visible)bugs.push(`[${view}] le rappel est encore visible après ${((Date.now()-t0)/1000).toFixed(1)} s`);
  }
  await p.context().close();
}
{ // tactile : pas de rappel clavier
  const p=await open(b,'portrait',{touch:true});await fns(p);
  await match(p,{freeze:false});
  // un vrai toucher sur le jeu : c'est lui qui met le HUD en mode tactile (le début de match relit input.isTouch)
  await p.touchscreen.tap(100,500);await p.waitForTimeout(800);
  if(!await p.evaluate(()=>window.__game.ui.root.classList.contains('is-touch')))await p.evaluate(()=>window.__game.ui.setTouchMode(true));
  await p.waitForTimeout(400);
  const a=await rappel(p);
  console.log('[portrait tactile] rappel :',JSON.stringify(a));
  if(a.existe&&a.visible)bugs.push('[portrait tactile] le rappel clavier est affiché en mode tactile');
  await p.context().close();
}
{ // menu : comment gagner des points
  const p=await open(b,'desktop');await fns(p);
  await p.evaluate(()=>window.__game.ui.showScreen('solo'));await p.waitForTimeout(400);
  const lire=async(arme)=>{await p.locator('.gp-screen--solo .gp-wcard',{hasText:arme}).click();await p.waitForTimeout(250);
    return p.evaluate(()=>{const w=document.querySelector('.gp-screen--solo .gp-wpick');w.querySelector('.gp-skins')?.scrollIntoView({block:'end',behavior:'instant'});
      return [...w.querySelectorAll('.gp-skins, .gp-skins *')].filter(e=>window.__vis(e)&&!e.children.length).map(e=>e.textContent.replace(/\s+/g,' ').trim()).join(' | ')});};
  const t=await lire('Requin');
  console.log('[menu] Requin :',t);
  await p.evaluate(()=>document.querySelector('.gp-screen--solo .gp-skins').scrollIntoView({block:'end',behavior:'instant'}));await p.waitForTimeout(200);
  await shot(p,'p6-menu-points');
  for(const m of ['+5 par match','+2 par élimination','+5 si victoire','B à 25 pts','C à 70 pts'])if(!t.includes(m))bugs.push(`[menu] sous les skins, il manque « ${m} »`);
  for(const arme of ['Résonance','Éclipse']){const u=await lire(arme);console.log(`[menu] ${arme} :`,u||'(rien)');
    if(!/Pas de skin pour cette arme/.test(u))bugs.push(`[menu] ${arme} : pas de ligne « Pas de skin pour cette arme »`);
    if(arme==='Résonance')await shot(p,'p6-menu-sans-skin');}
  await p.context().close();
}
}finally{await b.close();}
process.exit(verdict('ui-rappels',bugs));

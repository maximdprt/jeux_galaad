// Tout le menu au clavier (choix du poulpe, de la technique, de l'arme, lancement), choix enregistré,
// HUD sans écriture inutile dans la page quand rien ne change, et aucune animation avec prefers-reduced-motion.
import {launch,open,fns,shot,verdict} from './ui-lib.mjs';
const b=await launch();const bugs=[];
try{
  const p=await open(b,'desktop');await fns(p);
  const actif=()=>p.evaluate(()=>{const e=document.activeElement;return {corps:e===document.body,t:(e.textContent||e.getAttribute('aria-label')||e.value||'').trim(),hero:e.dataset.diver,move:e.dataset.move,arme:e.closest('.gp-wcard')?.textContent.trim(),
    cadre:getComputedStyle(e.matches('.gp-sr')?e.closest('label'):e).outlineStyle}});
  // Tab depuis le début de l'écran jusqu'à la condition ; chaque arrêt doit montrer le focus
  const jusqua=async(test,nom)=>{for(let i=0;i<40;i++){await p.keyboard.press('Tab');const a=await actif();if(a.corps)continue;if(a.cadre!=='solid')bugs.push(`focus invisible sur « ${a.t} »`);if(test(a))return;}bugs.push('inatteignable au clavier : '+nom);};
  await jusqua(a=>a.t.startsWith('Contre les bots'),'Jouer');await p.keyboard.press('Enter');
  await p.waitForFunction(()=>__game.ui.currentScreen==='solo');await p.waitForTimeout(300);
  await p.evaluate(()=>document.querySelector('.gp-screen--solo .gp-back').focus());
  await jusqua(a=>a.t==='Poulpe'&&!a.hero,'onglet Poulpe');await p.keyboard.press('Enter');
  await jusqua(a=>a.hero==='1','Perle');await p.keyboard.press('Enter');
  await jusqua(a=>a.move==='1','seconde technique');await p.keyboard.press('Enter');
  await p.evaluate(()=>document.querySelector('.gp-screen--solo .gp-back').focus());await jusqua(a=>a.t==='Arme'&&!a.arme,'onglet Arme');await p.keyboard.press('Enter');
  await jusqua(a=>!!a.arme,'armes');await p.keyboard.press('ArrowRight');
  const arme=(await actif()).arme;
  const choix=await p.evaluate(()=>({hero:__game.ui.hero,techs:__game.settings.techs,stock:JSON.parse(localStorage.getItem('gravipoulpe.settings.v1')||'{}').techs}));
  console.log('choix au clavier',JSON.stringify(choix),arme);
  if(choix.hero!==1||choix.techs?.[1]!==1)bugs.push('la technique choisie n\'arrive pas dans game.settings.techs '+JSON.stringify(choix));
  if(choix.stock?.[1]!==1)bugs.push('la technique choisie n\'est pas enregistrée');
  await jusqua(a=>a.t==="C'est parti","C'est parti");await p.keyboard.press('Enter');
  await p.waitForFunction(()=>__game.mode==='match'&&__game.ui.currentScreen==='none');
  // HUD : mêmes valeurs deux fois de suite = zéro écriture
  const r=await p.evaluate(async()=>{const g=__game,h=g.ui.hud;g.renderer.setAnimationLoop(null);
    await new Promise(r=>setTimeout(r,1500));let last;const up=h.update.bind(h);h.update=s=>{last={...s,fps:null};up(last)};g._frame(g.last+32);
    const n=[];const o=new MutationObserver(m=>n.push(...m));o.observe(h.root,{subtree:true,childList:true,attributes:true,characterData:true});
    for(let i=0;i<60;i++)up(last);await new Promise(r=>setTimeout(r,50));o.disconnect();return n.map(m=>m.type+' '+(m.target.className||m.target.parentNode?.className));});
  console.log('écritures pour 60 mises à jour identiques :',r.length);
  if(r.length)bugs.push('le HUD réécrit la page sans changement : '+[...new Set(r)].slice(0,5).join(', '));
  await shot(p,'p7-hud');await p.context().close();

  const q=await open(b,'desktop');await q.emulateMedia({reducedMotion:'reduce'});
  const boucles=await q.evaluate(()=>{const u=__game.ui;u.setInGame(true);u.showScreen('none');u.hud.root.classList.add('is-low');
    return document.getAnimations().filter(a=>a.effect.getTiming().iterations===Infinity).length});
  if(boucles)bugs.push(boucles+' animation(s) sans fin malgré prefers-reduced-motion');
  await q.context().close();
}finally{await b.close();}
process.exit(verdict('ui-clavier',bugs));

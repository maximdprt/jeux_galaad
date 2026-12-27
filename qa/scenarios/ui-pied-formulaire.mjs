// Problème 1 : le pied « C'est parti » ne doit rien recouvrir du formulaire (solo et en ligne), et tout doit rester atteignable.
import {launch,open,fns,shot,verdict} from './ui-lib.mjs';
const b=await launch();const bugs=[];
try{
for(const view of ['desktop','portrait','paysage']){
  for(const ecran of ['solo','online']){
    const p=await open(b,view,{touch:view!=='desktop'});
    await fns(p);
    await p.evaluate(e=>window.__game.ui.showScreen(e),ecran);
    await p.waitForTimeout(500);
    // une arme avec skins (Rafale corail) pour que la rangée de skins existe
    await p.evaluate(()=>window.__game.ui.tab('arme')); // grand écran : trois onglets
    await p.locator(`.gp-screen--${ecran} .gp-wcard`,{hasText:'Requin'}).click();
    await p.evaluate(e=>{const s=document.querySelector('.gp-screen--'+e);for(const x of [s,...s.querySelectorAll('*')])if(x.scrollTop)x.scrollTop=0;},ecran);
    await p.waitForTimeout(250);
    if(ecran==='solo')await shot(p,'p1-solo-'+view+'-haut');
    const res=await p.evaluate(async(ecran)=>{
      const S=document.querySelector('.gp-screen--'+ecran),out=[];
      const foot=S.querySelector('.gp-foot'),onglet=n=>window.__game.ui.tab({armes:'arme',skins:'arme',poulpe:'poulpe'}[n]||'partie');
      const cibles={armes:'.gp-wpick__grid',skins:'.gp-skins__row',poulpe:'.gp-crew',mode:'.gp-rule',carte:'.gp-maps',difficulte:'.gp-opts > .gp-field'};
      const pied=()=>{ if(!foot)return null; const pos=getComputedStyle(foot).position; return {pos,r:window.__vis(foot)}; };
      const f0=pied();
      // a) sans défiler : rien de visible sous le pied
      for(const [n,sel] of Object.entries(cibles)){onglet(n);const e=S.querySelector(sel);if(!e){out.push(n+' introuvable');continue;}
        const v=window.__vis(e); if(f0&&f0.r&&window.__hit(v,f0.r,2))out.push(`sans défiler : « ${n} » [${v.t}..${v.b}] passe sous le pied [${f0.r.t}..${f0.r.b}] (position ${f0.pos})`);}
      // b) chaque cible amenée à l'écran : visible en entier (ou remplit la zone), jamais sous le pied
      for(const [n,sel] of Object.entries(cibles)){onglet(n);const e=S.querySelector(sel);if(!e)continue;
        for(const block of ['end','start']){
          e.scrollIntoView({block,behavior:'instant'}); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const f=pied(),v=window.__vis(e),r=e.getBoundingClientRect();
          if(!v){out.push(`« ${n} » invisible après défilement (${block})`);continue;}
          if(f&&f.r&&window.__hit(v,f.r,2))out.push(`après défilement ${block} : « ${n} » [${v.t}..${v.b}] sous le pied [${f.r.t}..${f.r.b}]`);
          const bord=block==='end'?Math.abs(v.b-Math.round(r.bottom))<=2:Math.abs(v.t-Math.round(r.top))<=2;
          if(!bord)out.push(`« ${n} » : bord ${block==='end'?'bas':'haut'} inatteignable (visible ${v.t}..${v.b}, réel ${Math.round(r.top)}..${Math.round(r.bottom)})`);
          if(block==='end'&&f&&f.r){const x=(v.l+v.r)/2,y=v.b-3,h=document.elementFromPoint(x,y);if(h&&foot.contains(h))out.push(`« ${n} » : le pied reçoit le clic en (${x|0},${y|0})`);}
        }}
      // c) solo : le bouton de lancement reste à l'écran sans défiler
      if(ecran==='solo'){S.querySelectorAll('*').forEach(x=>{if(x.scrollTop)x.scrollTop=0});S.scrollTop=0;await new Promise(r=>requestAnimationFrame(r));
        const go=S.querySelector('.gp-foot button[type=submit]'),r=go.getBoundingClientRect();
        if(r.bottom>innerHeight+1||r.top<0)out.push(`« C'est parti » hors écran sans défiler [${r.top|0}..${r.bottom|0}] / ${innerHeight}`);}
      return {out,pied:f0};
    },ecran);
    console.log(`[${view}/${ecran}] pied=${JSON.stringify(res.pied)} défauts=${res.out.length}`);
    for(const x of res.out)bugs.push(`[${view}/${ecran}] ${x}`);
    if(ecran==='solo'){await p.evaluate(()=>document.querySelector('.gp-screen--solo .gp-opts > .gp-field').scrollIntoView({block:'end',behavior:'instant'}));await p.waitForTimeout(150);await shot(p,'p1-solo-'+view+'-bas');}
    await p.context().close();
  }
}
}finally{await b.close();}
process.exit(verdict('ui-pied-formulaire',bugs));

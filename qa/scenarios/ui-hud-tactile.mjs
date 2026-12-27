// Problème 3 : HUD tactile en portrait (390 px) : rien ne déborde, rien ne se chevauche (vie / bulle / dash contre barre des équipes et score).
import {launch,open,match,fns,shot,verdict} from './ui-lib.mjs';
const b=await launch();const bugs=[];
try{
for(const view of ['portrait',{width:360,height:740},'paysage']){
  const nom=typeof view==='string'?view:view.width+'x'+view.height;
  for(const rule of [0,1,2]){
    const p=await open(b,view,{touch:true});
    await fns(p);
    await match(p,{rule});
    await p.evaluate(()=>{const u=window.__game.ui;u.setTouchMode(true);u.hud.root.classList.add('is-protect','has-fps');});
    await p.waitForTimeout(350);
    if(rule===0)await shot(p,'p3-hud-tactile-'+nom);
    const res=await p.evaluate(()=>{
      const W=innerWidth,out=[],V=window.__vis,Q=s=>document.querySelector(s);
      const sel=['.gp-top','.gp-teams','.gp-squad--my','.gp-squad--en','.gp-mode','.gp-score','.gp-tank','.gp-vitals','.gp-protect','.gp-move','.gp-hp','.gp-tl','.gp-joy','.gp-tb--fire','.gp-tb--tech','.gp-tb--surf','.gp-tb--encre','.gp-tb--jump','.gp-tb--grapple','.gp-tb--pause'];
      const R={};for(const s of sel)if(!Q(s))out.push(s+' introuvable');
      for(const s of sel){const e=Q(s);if(!e)continue;const r=e.getBoundingClientRect();if(!V(e))continue;R[s]={l:Math.round(r.left),t:Math.round(r.top),r:Math.round(r.right),b:Math.round(r.bottom)};
        if(r.left<-0.5||r.right>W+0.5)out.push(`${s} déborde [${Math.round(r.left)}..${Math.round(r.right)}] pour ${W} px`);}
      for(const b of document.querySelectorAll('.gp-tb')){const r=b.getBoundingClientRect();if(r.width<44||r.height<44)out.push(`${b.className} trop petit (${r.width|0}x${r.height|0})`);}
      let dans=0;const mates=[...document.querySelectorAll('.gp-mate')];
      for(const m of mates){const r=m.getBoundingClientRect();if(r.left>=-0.5&&r.right<=W+0.5&&r.width>=12)dans++;}
      if(dans!==mates.length)out.push(`${dans} poulpes sur ${mates.length} visibles en entier`);
      const groupes=[['.gp-top'],['.gp-vitals'],['.gp-tank'],['.gp-tl'],['.gp-joy'],['.gp-tb--fire'],['.gp-tb--tech'],['.gp-tb--surf'],['.gp-tb--encre'],['.gp-tb--jump'],['.gp-tb--grapple'],['.gp-tb--pause']].map(g=>g[0]).filter(s=>R[s]);
      for(let i=0;i<groupes.length;i++)for(let j=i+1;j<groupes.length;j++){const a=R[groupes[i]],c=R[groupes[j]];
        const rond=s=>/gp-(joy|tb)/.test(s);
        if(rond(groupes[i])&&rond(groupes[j])){const d=Math.hypot((a.l+a.r)/2-(c.l+c.r)/2,(a.t+a.b)/2-(c.t+c.b)/2);if(d>=(a.r-a.l)/2+(c.r-c.l)/2-1)continue;}
        if(window.__hit(a,c,1))out.push(`${groupes[i]} [${a.l},${a.t}..${a.r},${a.b}] chevauche ${groupes[j]} [${c.l},${c.t}..${c.r},${c.b}]`);}
      // le détail qui gêne : bulle, dash, vie contre équipes et score
      for(const a of ['.gp-protect','.gp-move','.gp-hp'])for(const c of ['.gp-squad--my','.gp-squad--en','.gp-mode','.gp-score'])if(R[a]&&R[c]&&window.__hit(R[a],R[c],1))out.push(`${a} recouvre ${c}`);
      return {out,top:R['.gp-top'],vit:R['.gp-vitals']};
    });
    console.log(`[${nom}/règle ${rule}] top=${JSON.stringify(res.top)} vitals=${JSON.stringify(res.vit)} défauts=${res.out.length}`);
    for(const x of [...new Set(res.out)])bugs.push(`[${nom}/règle ${rule}] ${x}`);
    await p.context().close();
  }
}
}finally{await b.close();}
process.exit(verdict('ui-hud-tactile',bugs));

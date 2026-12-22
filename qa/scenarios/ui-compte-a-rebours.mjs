// Problème 4 : le gros chiffre du compte à rebours (et l'annonce du mode) ne doit pas recouvrir le bandeau de score.
import {launch,open,match,fns,shot,verdict} from './ui-lib.mjs';
const b=await launch();const bugs=[];
try{
for(const view of ['petit','desktop','paysage','portrait']){
  const p=await open(b,view,{touch:view==='paysage'||view==='portrait'});
  await fns(p);
  await match(p,{rule:0});
  if(view==='paysage'||view==='portrait')await p.evaluate(()=>{const u=window.__game.ui;u.setTouchMode(true);u.hud.root.classList.add('is-protect');});
  for(const [t,s,nom] of [['3','','chiffre'],['Survie','Trois vies par joueur. Élimine toute l’équipe adverse.','annonce']]){
    await p.evaluate(([t,s])=>window.__game.ui.hud.bigMessage(t,s,6000),[t,s]);
    await p.waitForTimeout(900);
    if(nom==='chiffre'||view==='petit')await shot(p,'p4-'+nom+'-'+view);
    const res=await p.evaluate(()=>{
      const V=window.__vis,Q=s=>document.querySelector(s),out=[];
      const big=V(Q('.gp-big__t')),sub=Q('.gp-big__s').textContent?V(Q('.gp-big__s')):null;
      if(!big)return {out:['gros texte invisible'],big};
      for(const s of ['.gp-teams','.gp-mode','.gp-vitals','.gp-tank','.gp-tb--pause']){if(!Q(s)){out.push(s+' introuvable');continue;}const r=V(Q(s));if(!r)continue;
        if(window.__hit(big,r,1))out.push(`le gros texte [${big.t}..${big.b}] recouvre ${s} [${r.t}..${r.b}]`);
        if(sub&&window.__hit(sub,r,1))out.push(`le sous-titre recouvre ${s}`);}
      if(big.b>innerHeight||(sub&&sub.b>innerHeight))out.push('le message sort de l\'écran');
      return {out,big,pl:V(Q('.gp-teams'))};
    });
    console.log(`[${view}/${nom}] gros=${JSON.stringify(res.big)} score=${JSON.stringify(res.pl)} défauts=${res.out.length}`);
    for(const x of res.out)bugs.push(`[${view}/${nom}] ${x}`);
  }
  await p.context().close();
}
}finally{await b.close();}
process.exit(verdict('ui-compte-a-rebours',bugs));

// Problème 5 : tableau des scores (Tab) : titre selon le mode, colonne « Écart » expliquée, noms (14 caractères au plus) entiers en 1280x720.
import {launch,open,match,fns,shot,verdict} from './ui-lib.mjs';
const RULES=['Survie','Élimination','Capture'];
const b=await launch();const bugs=[];
try{
for(const rule of [0,1,2]){
  const p=await open(b,'desktop');
  await fns(p);
  await match(p,{rule});
  await p.evaluate(()=>{const g=window.__game;const rows=g._scoreRows().map((r,i)=>r.isMe?{...r,name:'Poulpe Maximal'}:i===3?{...r,name:'WWWWWWWWWWWWWW'}:r);g.ui.hud.scoreboard(true,rows);});
  await p.waitForTimeout(450);
  await shot(p,'p5-scores-'+RULES[rule].toLowerCase().normalize('NFD').replace(/[^a-z]/g,''));
  const res=await p.evaluate((mode)=>{
    const out=[],sb=document.querySelector('.gp-sb'),V=window.__vis;
    const titre=sb.querySelector('.gp-sb__title').textContent.trim();
    if(!titre.includes(mode))out.push(`titre « ${titre} » alors que le mode est ${mode}`);
    if(/Contrôle du terrain/.test(titre))out.push(`titre « ${titre} » : parle de contrôle du terrain`);
    const ths=[...sb.querySelectorAll('thead th')].map(t=>({t:t.textContent.trim(),title:t.title||t.querySelector('[title]')?.title||''}));
    const txt=sb.innerText;
    for(const h of ths)if(h.t==='Écart'&&!h.title&&!/éliminations\s*(moins|−|-)\s*morts/i.test(txt))out.push('colonne « Écart » sans explication (ni title, ni légende)');
    const noms=[];
    for(const td of sb.querySelectorAll('tbody tr:not([hidden]) td.gp-c-name')){const n=td.querySelector('.gp-nm');
      const r=n.getBoundingClientRect(),c=td.getBoundingClientRect();
      const coupe=td.scrollWidth>td.clientWidth+1||r.right>c.right+0.5;
      noms.push(n.textContent+(coupe?' (COUPÉ)':''));
      if(coupe)out.push(`nom tronqué « ${n.textContent} » (${n.textContent.length} car., cellule ${Math.round(c.width)} px, contenu ${td.scrollWidth} px)`);}
    const r=sb.getBoundingClientRect();
    if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)out.push(`tableau hors écran [${r.left|0},${r.top|0}..${r.right|0},${r.bottom|0}]`);
    if(sb.scrollHeight>sb.clientHeight+1)out.push(`tableau rogné en hauteur (${sb.scrollHeight} > ${sb.clientHeight})`);
    return {out,titre,ths:ths.map(h=>h.t+(h.title?' ['+h.title+']':'')),noms};
  },RULES[rule]);
  console.log(`[${RULES[rule]}] titre=« ${res.titre} » colonnes=${JSON.stringify(res.ths)}\n   noms=${res.noms.join(', ')}`);
  for(const x of res.out)bugs.push(`[${RULES[rule]}] ${x}`);
  await p.context().close();
}
}finally{await b.close();}
process.exit(verdict('ui-scores',bugs));

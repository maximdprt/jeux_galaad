// Outils communs des scénarios ui-*.mjs (correcteur B). Chaque scénario sort 1 si le bug est présent, 0 sinon.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
export const SHOTS=new URL('../runs/correcteurB/',import.meta.url).pathname;
fs.mkdirSync(SHOTS,{recursive:true});
export const TAG=process.env.UI_TAG||'apres'; // UI_TAG=avant pour les captures d'avant correction
export const VIEWS={desktop:{width:1280,height:720},portrait:{width:390,height:844},paysage:{width:844,height:390},petit:{width:640,height:360}};
export async function launch(){return chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});}
/** Ouvre le jeu. touch=true : contexte tactile (téléphone). query : paramètres en plus de ?qa&quality=low. */
export async function open(b,view,{touch=false,query=''}={}){
  const ctx=await b.newContext({viewport:VIEWS[view]||view,hasTouch:touch,isMobile:touch});
  const p=await ctx.newPage();
  p.errors=[];
  p.on('pageerror',e=>{p.errors.push(e.message);console.log('pageerror:',e.message)});
  p.setDefaultTimeout(20000);
  await p.goto(new URL('../../dist/index.html?qa&quality=low'+query,import.meta.url).href);
  await p.waitForFunction(()=>window.__game&&window.__QA__&&window.__game.ui.currentScreen==='title');
  return p;
}
/** Lance un match solo puis fige la boucle de rendu (le HUD reste mesurable, la page reste réactive). */
export async function match(p,{rule=0,weapon=7,frames=3,freeze=true}={}){
  await p.evaluate(({rule,weapon})=>window.__QA__.start({mapIndex:0,rule,weapon,hero:0}),{rule,weapon});
  await p.waitForFunction(()=>window.__game.mode==='match'&&window.__game.ui.currentScreen==='none');
  if(freeze)await p.evaluate(n=>{const g=window.__game;g.renderer.setAnimationLoop(null);for(let i=0;i<n;i++)g._frame(g.last+32);},frames);
}
export const shot=(p,name)=>p.screenshot({path:SHOTS+name+'-'+TAG+'.png'});
/** Dans la page : rectangles visibles (rognés par les ancêtres qui coupent) et recouvrements. */
export const PAGE_FNS=`
window.__vis=(e)=>{ if(!e)return null; const cs=getComputedStyle(e); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0)return null;
  let r=e.getBoundingClientRect(); let b={l:r.left,t:r.top,r:r.right,b:r.bottom}; if(r.width<=0||r.height<=0)return null;
  for(let a=e.parentElement;a;a=a.parentElement){const s=getComputedStyle(a); if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0)return null;
    if(/(auto|scroll|hidden|clip)/.test(s.overflowY+s.overflowX)){const q=a.getBoundingClientRect(); b={l:Math.max(b.l,q.left),t:Math.max(b.t,q.top),r:Math.min(b.r,q.right),b:Math.min(b.b,q.bottom)};}}
  b={l:Math.max(b.l,0),t:Math.max(b.t,0),r:Math.min(b.r,innerWidth),b:Math.min(b.b,innerHeight)};
  return b.r-b.l>0.5&&b.b-b.t>0.5?{l:Math.round(b.l),t:Math.round(b.t),r:Math.round(b.r),b:Math.round(b.b)}:null; };
window.__hit=(a,b,tol=1)=>!!a&&!!b&&Math.min(a.r,b.r)-Math.max(a.l,b.l)>tol&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>tol;
window.__q=(s)=>document.querySelector(s);
`;
export async function fns(p){await p.addScriptTag({content:PAGE_FNS});}
export function verdict(nom,bugs){
  if(bugs.length){console.log('\nÉCHEC '+nom+' : '+bugs.length+' défaut(s)');for(const x of bugs)console.log(' - '+x);}
  else console.log('\nRÉUSSI '+nom);
  return bugs.length?1:0;
}

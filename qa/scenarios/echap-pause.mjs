// Échap doit ouvrir ET fermer la pause, une fois chacun (bug : la pause se rouvrait à l'image suivante).
// Sortie 1 si le bug est présent, 0 sinon.
import {chromium} from 'playwright-core';
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const fails=[];
try{
  const p=await b.newPage({viewport:{width:1280,height:720}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../../dist/index.html?qa&autostart&quality=low',import.meta.url).href);
  await p.waitForFunction(()=>window.__game&&window.__QA__&&__QA__.state().mode==='match',null,{timeout:60000});
  const st=()=>p.evaluate(()=>({screen:__game.ui.currentScreen,paused:__game.paused}));
  // attend n images du jeu (le jeu lit les touches une fois par image)
  const frames=(n=4)=>p.evaluate((n)=>new Promise(r=>{let i=0;const f=()=>(++i>=n?r():requestAnimationFrame(f));requestAnimationFrame(f)}),n);
  const settle=async()=>{await frames(4);await p.waitForTimeout(400);await frames(2);return st()};
  for(let i=1;i<=3;i++){
    await p.keyboard.press('Escape');
    let s=await settle();
    console.log(`cycle ${i} Échap n°1 -> écran=${s.screen} paused=${s.paused}`);
    if(s.screen!=='pause'||!s.paused)fails.push(`cycle ${i}: Échap n'ouvre pas la pause (${s.screen})`);
    await p.keyboard.press('Escape');
    s=await settle();
    console.log(`cycle ${i} Échap n°2 -> écran=${s.screen} paused=${s.paused}`);
    if(s.screen!=='none'||s.paused)fails.push(`cycle ${i}: Échap ne reprend pas la partie (${s.screen}, paused=${s.paused})`);
    if(s.screen==='pause'){await p.evaluate(()=>__game._resume());await frames(3);}
  }
  // touche P : bascule sans passer par l'UI, ne doit pas régresser
  await p.keyboard.press('KeyP');let s=await settle();
  if(s.screen!=='pause')fails.push(`P n'ouvre pas la pause (${s.screen})`);
  await p.keyboard.press('KeyP');s=await settle();
  if(s.screen!=='none')fails.push(`P ne reprend pas (${s.screen})`);
  // bouton Reprendre puis Échap : la pause doit se rouvrir
  await p.keyboard.press('Escape');await settle();
  await p.locator('[data-ref="resume"]').click();s=await settle();
  if(s.screen!=='none')fails.push(`bouton Reprendre ne reprend pas (${s.screen})`);
  await p.keyboard.press('Escape');s=await settle();
  if(s.screen!=='pause')fails.push(`Échap après le bouton Reprendre n'ouvre pas la pause (${s.screen})`);
  if(errors.length)fails.push('erreurs page: '+errors.join(' | '));
}catch(e){fails.push('exception: '+e.message)}finally{await b.close()}
if(fails.length){console.log('VERDICT echap-pause: ÉCHEC — '+fails.join(' ; '));process.exit(1)}
console.log('VERDICT echap-pause: RÉUSSI — Échap ouvre et ferme la pause, une fois chacun');

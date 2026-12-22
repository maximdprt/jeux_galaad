// Ouvre dist/index.html dans Chrome, boucle de rendu coupée : les tests font avancer la simulation eux-mêmes.
import {chromium} from 'playwright-core';
export async function jeu(options=''){
  const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--allow-file-access-from-files']});
  const errors=[];
  const page=await browser.newPage({viewport:{width:640,height:360}});
  page.setDefaultTimeout(120000);
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
  await page.goto(new URL('../dist/index.html?qa&quality=low'+options,import.meta.url).href);
  await page.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  await page.evaluate(()=>__game.renderer.setAnimationLoop(null));
  return {browser,page,errors};
}

// Planche de revue visuelle : node qa/revue.mjs <dossier> [sections séparées par des virgules : menu,cartes,fps,poulpes]
// Rend image par image (boucle coupée) pour rester utilisable sans GPU.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
const out=process.argv[2]||'qa/runs/revue/courant', want=(process.argv[3]||'menu,cartes,fps,poulpes').split(',');
fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const errs=[];
const p=await b.newPage({viewport:{width:1280,height:720}});p.setDefaultTimeout(180000);
p.on('pageerror',e=>errs.push(e.message));
await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
await p.waitForFunction(()=>window.__game&&__game.ui&&__game.ui.currentScreen==='title');
const save=(n,d)=>fs.writeFileSync(`${out}/${n}.jpg`,Buffer.from(d.split(',')[1],'base64'));
if(want.includes('menu')){
  await p.waitForTimeout(1500);await p.screenshot({path:`${out}/menu-titre.jpg`,quality:85,type:'jpeg'});
  await p.getByText('Jouer contre des bots',{exact:true}).first().click();await p.waitForTimeout(1500);
  await p.screenshot({path:`${out}/menu-solo.jpg`,quality:85,type:'jpeg'});
}
// helper : cam(pos,look) rend le monde sans l'arme FPS
await p.evaluate(()=>{window.__cam=(g,pos,look,fov=60)=>{const c=g.camera;const V=c.position.constructor;const old=[c.position.clone(),c.quaternion.clone(),c.fov];
  c.position.set(...pos);c.up.set(0,1,0);c.lookAt(new V(...look));c.fov=fov;c.updateProjectionMatrix();c.updateMatrixWorld(true);
  const vm=g.viewmodel?.root||g.viewmodel?.group;const v=vm?.visible;if(vm)vm.visible=false;
  const lv=g.local?.model?.root?.visible;if(g.local?.model)g.local.model.root.visible=false;
  if(window.__gros)for(const o of g.combatants)if(!o.isLocal&&(o.alive||o.model.deathT>=0)){o.model.root.visible=true;o.model.avatar?.setDistance(1);} // le jeu trie selon la caméra du joueur
  g.renderer.info.autoReset=false;g.renderer.info.reset();
  g.env?.update?.(c,c.position,'high');g.post.render(0.016);
  const inf={calls:g.renderer.info.render.calls,tris:g.renderer.info.render.triangles};g.renderer.info.autoReset=true;
  const d=g.renderer.domElement.toDataURL('image/jpeg',.88);
  if(vm)vm.visible=v;if(g.local?.model)g.local.model.root.visible=lv;c.position.copy(old[0]);c.quaternion.copy(old[1]);c.fov=old[2];c.updateProjectionMatrix();return {d,inf}};});
if(want.includes('cartes'))for(const m of [0,1,2]){
  const r=await p.evaluate(m=>{const g=__game;__QA__.seed(5);__QA__.start({weapon:5,rule:1,mapIndex:m});g.renderer.setAnimationLoop(null);g._applySettings({quality:'high'},false);g.matchState='playing';
    for(let i=0;i<60;i++){g.qaInput={};g._frame(g.last+33);}
    const V=[['ensemble',[52,40,66],[0,0,0],58],['sol',[0,1.7,44],[0,3,0],75],['etage',[20,9,20],[-12,2,-14],72],['ras',[14,1.6,6],[-20,2.5,-18],72]];
    return V.map(([n,a,l,f])=>[n,__cam(g,a,l,f)]);},m);
  for(const [n,x] of r){save(`carte${m}-${n}`,x.d);console.log('carte',m,n,JSON.stringify(x.inf));}
}
if(want.includes('fps'))for(const w of [5,0,10,1,2,11,12,13,14]){
  const d=await p.evaluate(w=>{const g=__game;__QA__.seed(3);__QA__.start({weapon:w,rule:1,mapIndex:w%3,hero:w%5});g.renderer.setAnimationLoop(null);g._applySettings({quality:'high'},false);g.matchState='playing';
    const shots=[];const cap=()=>g.renderer.domElement.toDataURL('image/jpeg',.85);
    for(let i=0;i<30;i++){g.qaInput={};g._frame(g.last+33);}shots.push(['repos',cap()]);
    for(let i=0;i<30;i++){g.qaInput={fireHeld:i<24};g._frame(g.last+33);if(i===8||i===26)shots.push(['tir'+i,cap()]);}
    g.qaInput={};return shots},w);
  for(const [n,x] of d)save(`fps-w${w}-${n}`,x);
}
if(want.includes('poulpes'))for(let h=0;h<5;h++){
  const r=await p.evaluate(h=>{const g=__game;__QA__.seed(3);__QA__.start({weapon:5,rule:1,mapIndex:0,hero:0});g.renderer.setAnimationLoop(null);g._applySettings({quality:'high'},false);g.matchState='playing';
    const c=g.combatants.find(x=>!x.isLocal);c.hero=c.body.hero=h;c.weaponType=[5,0,6,10,1][h];c.model.setHero(h);c.model.setWeaponType(c.weaponType,h%3);
    for(const o of g.combatants)if(o!==c&&!o.isLocal){o.body.pos.set(-30,.6,-40);o.brain={think:()=>({moveX:0,moveY:0,look:o.look.clone(),fwd:o.fwd.clone()}),reset(){}};}
    const V=c.body.pos.constructor;const base=[-9,.6,48];g.local.body.pos.set(-9,.6,56);
    c.body.placeAt(new V(...base),new V(0,1,0));let mv=0,jump=false,fire=false;
    c.brain={think:()=>({moveX:0,moveY:mv,jumpPressed:jump,jumpHeld:jump,fireHeld:fire,firePressed:fire,look:new V(1,0,0),fwd:new V(1,0,0)}),reset(){}};
    const shots=[];const at=(n,off)=>{const q=c.renderPos;shots.push([n,__cam(g,[q.x+off[0],q.y+off[1],q.z+off[2]],[q.x,q.y+.1,q.z],38)]);};
    for(let i=0;i<25;i++)g._frame(g.last+33);at('repos',[2.4,.7,2.4]);
    mv=1;for(let i=0;i<14;i++)g._frame(g.last+33);at('course',[.6,.6,3.4]);mv=0;for(let i=0;i<10;i++)g._frame(g.last+33);
    jump=true;for(let i=0;i<6;i++)g._frame(g.last+33);jump=false;for(let i=0;i<4;i++)g._frame(g.last+33);at('saut',[.6,.4,3.4]);for(let i=0;i<40;i++)g._frame(g.last+33);
    fire=true;for(let i=0;i<5;i++)g._frame(g.last+33);at('tir',[2.4,.7,2.4]);fire=false;
    c.alive=true;g._kill(c,g.local.id,5);for(let i=0;i<6;i++)g._frame(g.last+33);at('ko',[.6,.8,3.4]);
    return shots},h);
  for(const [n,x] of r)save(`poulpe${h}-${n}`,x.d);
}
console.log('erreurs',errs.slice(0,5), await p.evaluate(()=>__game.errors.slice(0,5)));
await b.close();

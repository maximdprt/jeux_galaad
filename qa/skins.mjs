// Skins d'armes : menu, vue FPS de chaque famille, déblocage en jouant. Captures dans qa/out/.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shot} from './shot.mjs';
const out=new URL('./out/',import.meta.url).pathname;fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const errors=[];
try{
const p=await b.newPage({viewport:{width:1280,height:760}});
p.on('pageerror',e=>{console.log(e.stack);errors.push(e.message)});
p.on('console',m=>{if(m.type()==='error')console.log('console:',m.text().slice(0,200))});
p.setDefaultTimeout(20000);
await p.goto(new URL('../dist/index.html?qa&skins=lock',import.meta.url).href);
await p.waitForFunction(()=>window.__game);
await p.evaluate(()=>localStorage.removeItem('gravipoulpe.skins.v1'));
await p.reload();await p.waitForFunction(()=>window.__game);
await p.getByText('Contre les bots',{exact:true}).first().click();
// Requin = Rafale corail (type 5)
await p.evaluate(()=>__game.ui.tab('arme'));await p.locator('.gp-screen--solo .gp-wcard',{hasText:'Requin'}).click();
await p.waitForTimeout(400);
const locked=await p.locator('.gp-screen--solo .gp-skin.is-locked').count();
assert.equal(locked,2,'B et C verrouillés au départ');
await p.locator('.gp-screen--solo .gp-skins').scrollIntoViewIfNeeded();
await shot(p,out+'menu-skins-verrouilles.jpg');
// progression : 3 matchs gagnés avec 5 éliminations = 3*(5+10+5)=60 pts -> B (25) débloqué, C (70) pas encore
const prog=await p.evaluate(()=>{
  const g=__game, res=[];
  for(let k=0;k<3;k++){
    g.startSolo({weapon:5,mapIndex:0,hero:0});
    g.renderer.setAnimationLoop(null);
    g.local.kills=5; g._endMatch(g.local.team,[100,10]);
    res.push(g.lastReward);
  }
  return res;
});
console.log(prog.map(r=>[r.gained,r.points,r.unlocked.map(u=>u.letter)]));
assert.deepEqual(prog.map(r=>r.points),[20,40,60]);
assert.deepEqual(prog[1].unlocked.map(u=>u.letter),['B']);
await p.waitForTimeout(600);
await shot(p,out+'resultats-deblocage.jpg');
const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('gravipoulpe.skins.v1')));
assert.equal(stored.points[5],60);
// equip B from the menu
await p.evaluate(()=>{__game._enterTitle?.();});
await p.goto(new URL('../dist/index.html?qa&skins=lock',import.meta.url).href);await p.waitForFunction(()=>window.__game);
await p.getByText('Contre les bots',{exact:true}).first().click();
await p.evaluate(()=>__game.ui.tab('arme'));await p.locator('.gp-screen--solo .gp-wcard',{hasText:'Requin'}).click();
await p.locator('.gp-screen--solo .gp-skin[data-skin="1"]').click();
await p.waitForTimeout(300);
assert.equal(await p.locator('.gp-screen--solo .gp-skin.is-on').getAttribute('data-skin'),'1');
await p.locator('.gp-screen--solo .gp-skins').scrollIntoViewIfNeeded();
await shot(p,out+'menu-skin-B-equipe.jpg');
await p.getByText("C'est parti",{exact:true}).first().click();
await p.evaluate(()=>__game.renderer.setAnimationLoop(null));
assert.equal(await p.evaluate(()=>__game.local.skin),1,'le skin équipé est porté en match');
// FPS view, every family, all 3 skins (?skins=all)
await p.goto(new URL('../dist/index.html?qa&skins=all',import.meta.url).href);await p.waitForFunction(()=>window.__game);
const fams=[[5,'requin'],[0,'dauphins'],[1,'manta'],[2,'espadon'],[10,'hippocampe'],[11,'marteau'],[12,'huitre'],[13,'meduse'],[14,'nautile'],[15,'orque']];
const perf=[];
for(const [type,name] of fams)for(const skin of [0,1,2]){
  const r=await p.evaluate(([type,skin])=>{
    const g=__game;
    g.skins.chosen[type]=skin;
    g.startSolo({weapon:type,mapIndex:type%3,hero:0});
    g.renderer.setAnimationLoop(null);
    g._applySettings({quality:'medium'},false);
    g.matchState='playing';
    for(let i=0;i<40;i++){g.qaInput={fireHeld:i>20&&i<34&&i%3!==0};g._frame(g.last+33);}
    g.qaInput={};g._frame(g.last+33);
    const info=g.renderer.info.render;
    const shot=g.renderer.domElement.toDataURL('image/jpeg',0.8);
    return {shot,skin:g.local.skin,vm:g.viewmodel.weapons.filter(Boolean).map(w=>w.mesh.name),calls:info.calls,tris:info.triangles,err:g.errors.slice(0,2)};
  },[type,skin]);
  assert.equal(r.skin,skin);
  perf.push([name,skin,r.calls,r.tris]);
  if(r.err.length)console.log(name,r.err);
  fs.writeFileSync(out+`fps-${name}-${'ABC'[skin]}.jpg`,Buffer.from(r.shot.split(',')[1],'base64'));
}
console.log(JSON.stringify(perf));
}finally{await b.close();}
console.log('errors',errors);
if(errors.length)process.exit(1);

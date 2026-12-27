// Banc photo des tirs : node qa/tirs.mjs <dossier> [cote,fps,impacts,effets] [armes ex. 5,0,1]
import {chromium} from 'playwright-core';
import fs from 'node:fs';
const out=process.argv[2]||'qa/runs/tirs',want=(process.argv[3]||'cote,fps,impacts,effets').split(',');
const armes=(process.argv[4]||'5,0,10,1,2,11,12,13,14').split(',').map(Number);
const NOMS={5:'1-requin',0:'2-dauphins',1:'3-manta',2:'4-espadon',10:'5-hippocampe',11:'6-marteau',12:'7-huitre',13:'8-meduse',14:'9-nautile'};
fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const errs=[],p=await b.newPage({viewport:{width:800,height:450}});p.setDefaultTimeout(200000);
p.on('pageerror',e=>errs.push(e.stack));p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall/.test(m.text()))errs.push(m.text().slice(0,400))});
await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
await p.evaluate(()=>{
  const g=__game,V=g.camera.position.constructor;window.V=V;
  const draw=g.post.render.bind(g.post);let quiet=true;
  g.post.render=dt=>{if(!quiet)draw(dt)};
  const jpg=()=>g.renderer.domElement.toDataURL('image/jpeg',.9);
  window.T={
    go(w,charge){ // stand dégagé, adversaires rangés hors champ
      __QA__.seed(7);__QA__.start({weapon:w,rule:1,mapIndex:0});g.renderer.setAnimationLoop(null);g.matchState='playing';
      for(const o of g.combatants)if(!o.isLocal){o.body.placeAt(new V(40,.55,-50),o.body.up);o.renderPos.copy(o.body.pos);o.brain={think:()=>({moveX:0,moveY:0,look:o.look.clone(),fwd:o.fwd.clone()}),reset(){}};}
      const c=g.local;c.body.placeAt(new V(-15,.55,43),c.body.up);c.renderPos.copy(c.body.pos);c.protectT=0;
      g.view.fwd.set(1,0,0);g.view.pitch=0;g.qaInput={};this.step(.4,20);return c;
    },
    step(t,n=1){for(let i=0;i<n;i++){g.acc=0;g._frame(g.last+t/n*1000);}},
    tick(t){g.projectiles.update(t);g.fx.update(t);g.time+=t;},
    fps(){quiet=false;g.renderer.info.autoReset=false;g.renderer.info.reset();g.post.render(0);quiet=true;this.inf=[g.renderer.info.render.calls,g.renderer.info.render.triangles];return jpg();},
    cam(a,l,fov=45){const c=g.camera,o=[c.position.clone(),c.quaternion.clone(),c.fov];
      c.position.set(...a);c.up.set(0,1,0);c.lookAt(new V(...l));c.fov=fov;c.updateProjectionMatrix();c.updateMatrixWorld(true);
      g.post.setViewmodelEnabled(false);const d=this.fps();g.post.setViewmodelEnabled(true);
      c.position.copy(o[0]);c.quaternion.copy(o[1]);c.fov=o[2];c.updateProjectionMatrix();c.updateMatrixWorld(true);return d;},
    foe(x,y,z){const o=g.combatants.find(a=>a.team!==g.local.team&&a.renderPos.x>39)||g.combatants.at(-1);o.body.placeAt(new V(x,y,z),o.body.up);o.renderPos.copy(o.body.pos);o.protectT=0;o.alive=true;o.health=100;o.look.set(-1,0,0);o.fwd.copy(o.look);return o;}
  };
});
const save=(n,d)=>fs.writeFileSync(`${out}/${n}.jpg`,Buffer.from(d.split(',')[1],'base64'));
const run=async(section,fn)=>{if(!want.includes(section))return;for(const w of armes){
  const r=await p.evaluate(fn,w);for(const [n,d] of r.shots)save(`${section}-${NOMS[w]}-${n}`,d);if(r.info)console.log(section,NOMS[w],JSON.stringify(r.info));}};

await run('cote',w=>{ // un pas = 1,5 m de trajet
  const g=__game,c=T.go(w),shots=[];
  const speed={5:82,0:75,1:38,2:170,6:34,8:50,10:72,7:56,9:39}[w];
  if(w===8)T.foe(-7,.55,43),T.foe(-3.5,1.4,41.6);
  g._launch(c,w,c.eye,new V(speed,0,0),1);if(w===0){T.tick(1.6/speed);g._launch(c,w,c.eye,new V(speed,0,0),1);}
  for(let i=1;i<=6;i++){for(let k=0;k<3;k++)T.tick(1.5/speed/3);shots.push([i,T.cam([-10.4,1.7,48.6],[-10.4,.95,43],55)]);}
  return {shots,info:T.inf};
});
await run('plan',w=>{ // gros plan qui suit la goutte de tête, alliée puis adverse
  const g=__game,c=T.go(w),W=g.projectiles,speed={5:82,0:75,1:38,2:170,6:34,8:50,10:72,7:56,9:39}[w],shots=[];
  for(const team of [1,2]){W.clear();g.fx.clear();W.launch(c,w,c.eye,new V(speed,0,0),1);
    for(let k=0;k<6;k++)T.tick(1/speed);c.team=team;g.fx.update(0);c.team=1;const q=W.list[W.list.length>>1].pos;shots.push([team===1?'a-allie':'b-adverse',T.cam([q.x+1.5,q.y+.5,q.z+2.2],[q.x-.5,q.y,q.z],45)]);}
  return {shots};
});
await run('fps',w=>{
  const g=__game;T.go(w);const shots=[],charger=w===2||w===9;let n=0;
  if(charger){g.qaInput={fireHeld:true};T.step(1,60);g.qaInput={};}else g.qaInput={fireHeld:true};
  for(let i=1;n<6&&i<60;i++){T.step(1/60);if([1,2,3,4,6,9].includes(i))shots.push([++n,T.fps()]);}
  g.qaInput={};return {shots,info:T.inf};
});
await run('impacts',w=>{
  const g=__game,c=T.go(w),shots=[],speed={5:82,0:75,1:38,2:170,6:34,8:50,10:72,7:56,9:39}[w];
  // sol à 45°, puis un poulpe adverse
  const dir=new V(1,0,0),sol=new V(1,-.9,0).normalize(),eye=new V(-13,3,43),h=g.arena.raycast(eye,sol,80);
  const go=(n,look,at)=>{for(let i=0;i<60&&g.projectiles.list.length&&!g.fx.nBursts;i++)T.tick(1/240);
    for(const [k,t] of [[1,.03],[2,.06],[3,.09],[4,.12]]){T.tick(t/2);T.tick(t/2);shots.push([n+k,T.cam(at,look,42)]);}};
  g.projectiles.clear();g.fx.clear();
  const q=h.point;g._launch(c,w,eye,sol.clone().multiplyScalar(speed),1);g.fx.clear();
  go('sol',[q.x,q.y+.3,q.z],[q.x-.6,q.y+1.5,q.z+3.6]);
  g.projectiles.clear();g.fx.clear();
  const o=T.foe(-8,.55,43);T.step(.1,6);g.fx.clear();g._launch(c,w,c.eye,dir.clone().multiplyScalar(speed),1);g.fx.clear();
  go('poulpe',[-8.4,.9,43],[-11,1.9,46.4]);
  return {shots};
});
if(want.includes('effets')){
  const r=await p.evaluate(()=>{
    const g=__game,c=T.go(5),shots=[],at=new V(-9,.95,43),up=new V(0,1,0),dir=new V(1,0,0),col=g.teamColors[1];
    const seq=(n,f,cam=[-9,2.1,48.4])=>{g.fx.clear();f();for(const [k,t] of [[1,.05],[2,.09],[3,.13],[4,.18]]){T.tick(t/2);T.tick(t/2);shots.push([n+k,T.cam(cam,[-9,1,43],42)]);}};
    seq('0ko-',()=>g.fx.ko(at,up,col));seq('1spawn-',()=>g.fx.spawn(at,up,col));seq('2land-',()=>g.fx.land(new V(-9,.02,43),up,1));
    for(const id of ['demitour','vague','meteore','propulsion','tornade'])seq('3move-'+id+'-',()=>g.fx.move(id,0,at,id==='meteore'?up:dir,col));
    seq('4filament-',()=>g.fx.arc(new V(-11,.9,43),new V(-7,1.6,43),col));
    // duel : même arme vue de face, alliée à gauche et adverse à droite
    g.fx.clear();g.projectiles.clear();const foe=T.foe(20,.55,42);
    const V0=(o,z,s)=>{g._launch(o,s,new V(6,1.1,z),new V(-40,0,0),1)};
    for(const [i,s] of [5,0,6].entries()){V0(c,44.6+i*.9,s);V0(foe,42-i*.9,s);}
    c.alive=true;T.tick(.12);shots.push(['5allie-adverse',T.cam([-3.2,1.4,43.3],[4,1.1,43.3],55)]);
    // volée serrée : dix poulpes qui tirent
    g.fx.clear();g.projectiles.clear();
    for(let k=0;k<40;k++){for(const [i,o] of g.combatants.entries()){if(k%(4+i%3)===0){const w=[5,0,10,1,2,11,12,13,14,5][i];g._launch(o,w,new V(o.team===1?-14:16,1,38+i),new V(o.team===1?60:-60,Math.random()*3,Math.random()*6-3),1);}}T.tick(1/60);}
    const info={projectiles:g.projectiles.list.length,gouttes:g.fx.nBeads,formes:g.fx.nBursts};
    shots.push(['6melee',T.cam([0,5,54],[0,.5,42],60)]);
    const before=T.inf.slice();for(const m of g.fx.water.batches)m.mesh.visible=false;T.cam([0,5,54],[0,.5,42],60);info.appels=before[0]-T.inf[0];info.triangles=before[1]-T.inf[1];
    return {shots,info};
  });
  for(const [n,d] of r.shots)save('effets-'+n,d);console.log('effets',JSON.stringify(r.info));
}
console.log('erreurs',errs.slice(0,6),await p.evaluate(()=>__game.errors.slice(0,5)));
await b.close();

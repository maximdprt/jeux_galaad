// Vue FPS seule, sur fond uni : node qa/armes.mjs <dossier> [types, ex. 5,0] [scènes : repos,tir,course,saut,vise,vide,charge,shift,sortie] [skin]
// Mesure aussi la place prise à l'écran : l'arme doit rester sous 58 % de la hauteur (0 = haut) et hors du viseur.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
const out=process.argv[2]||'qa/runs/revue/armes',types=(process.argv[3]||'5,0,10,1,2,11,12,13,14').split(',').map(Number);
const scenes=(process.argv[4]||'repos').split(','),skin=+(process.argv[5]||0);
fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1280,height:720}});p.setDefaultTimeout(180000);
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,600))});
await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
await p.waitForFunction(()=>window.__game&&__game.ui&&__game.ui.currentScreen==='title');
await p.evaluate(()=>{const g=__game;__QA__.seed(3);__QA__.start({weapon:5,rule:1,mapIndex:0,hero:0});g.renderer.setAnimationLoop(null);g.matchState='playing';
  for(let i=0;i<3;i++)g._frame(g.last+33);
  const S=g.scene.constructor,C=g.scene.fog.color.constructor,vide=new S();vide.background=new C(0x1d5a6c);g.local.protectT=0;g.post.uniforms.uProtect.value=0;g.post.scene=vide;});
const save=(n,d)=>fs.writeFileSync(`${out}/${n}.jpg`,Buffer.from(d.split(',')[1],'base64'));
let mauvais=0;
for(const w of types){
  const r=await p.evaluate(([w,scenes,skin])=>{
    const g=__game,vm=g.viewmodel,el=g.renderer.domElement,H=['#ff7418','#4df8b7','#396aff','#bb9cff','#ff699b'];
    g.skins.chosen[w]=skin;localStorage.setItem('gravipoulpe.skins.v1',JSON.stringify(g.skins));
    vm.setPilot(H[[5,1,0,2,10,13,14,11,12].indexOf(w)%5]);vm.setSkin(w);vm.setWeapon(w);vm.charge=0;
    const base={speed:0,grounded:true,pressure:.8};
    const pas=(n,s={},dt=1/60)=>{for(let i=0;i<n;i++)vm.update(dt,{...base,...s})};
    const cap=()=>{g.post.render(.016);return el.toDataURL('image/jpeg',.9)};
    const shots=[];const at=n=>shots.push([n,cap()]);
    pas(90);
    // Emprise à l'écran, arme seule
    const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d',{willReadFrequently:true});
    const lire=()=>{g.post.render(.016);x.drawImage(el,0,0,320,180);return x.getImageData(0,0,320,180).data};
    vm.droit.groupe.visible=vm.gauche.groupe.visible=false;const A=lire();vm.root.visible=false;const F=lire();vm.root.visible=true;vm.droit.groupe.visible=vm.gauche.groupe.visible=true;const T=lire();
    const mesure=A=>{let haut=180,gauche=320,n=0,mire=0;for(let i=0;i<A.length;i+=4){if(Math.abs(A[i]-F[i])+Math.abs(A[i+1]-F[i+1])+Math.abs(A[i+2]-F[i+2])<24)continue;const X=(i/4)%320,Y=(i/4/320)|0;n++;haut=Math.min(haut,Y);gauche=Math.min(gauche,X);if(Math.abs(X-160)<20&&Math.abs(Y-90)<20)mire++}return {haut:+(haut/180).toFixed(3),gauche:+(gauche/320).toFixed(3),aire:+(n/57600).toFixed(3),mire}};
    const m={arme:mesure(A),tout:mesure(T)};
    g.renderer.info.autoReset=false;g.renderer.info.reset();g.renderer.render(vm.scene,vm.camera);m.appels=g.renderer.info.render.calls;m.tri=g.renderer.info.render.triangles;g.renderer.info.autoReset=true;
    for(const s of scenes){
      if(s==='repos')at('repos');
      if(s==='tir'){at('tir-0');vm.fire();pas(2);at('tir-1');pas(2);at('tir-2');pas(3);at('tir-3');pas(4);at('tir-4');pas(8);at('tir-5');pas(40)}
      if(s==='course')for(let i=0;i<4;i++){pas(i?7:60,{speed:1});at('course-'+i)}
      if(s==='saut'){pas(4,{grounded:false});at('saut-0');pas(16,{grounded:false});at('saut-1');pas(1,{landed:10});pas(4);at('saut-2');pas(60)}
      if(s==='vise'){pas(12,{aiming:true});at('vise');pas(30)}
      if(s==='vide'){pas(20,{pressure:.03});at('vide-0');for(let i=0;i<4;i++){for(let k=0;k<14;k++)pas(1,{pressure:.05+(i*14+k)*.011});at('vide-'+(i+1))}pas(60,{pressure:1})}
      if(s==='charge')for(const q of [.3,.7,1]){vm.charge=q;pas(10);at('charge-'+q)}
      vm.charge=0;
      if(s==='shift'){for(let i=0;i<4;i++){for(let k=0;k<4;k++)pas(1,{move:{id:'demitour',t:(i*4+k)/16,side:1,phase:0}});at('shift-'+i)}pas(60)}
      if(s==='sortie'){vm.switchT=.5;for(let i=0;i<4;i++){pas(3);at('sortie-'+i)}pas(40)}
      if(s==='regard'){pas(5,{lookDX:60});at('regard-g');pas(60);pas(5,{lookDX:-60,lookDY:30});at('regard-d');pas(60)}
    }
    return {shots,m};},[w,scenes,skin]);
  for(const [n,d] of r.shots)save(`w${String(w).padStart(2,'0')}-${n}`,d);
  const ok=r.m.arme.haut >= .4&&!r.m.tout.mire;if(!ok)mauvais++;
  console.log('arme',w,ok?'ok ':'KO ',JSON.stringify(r.m));
}
console.log('erreurs',errs.slice(0,4),await p.evaluate(()=>__game.errors.slice(0,5)));
await b.close();
process.exit(errs.length||mauvais?1:0);

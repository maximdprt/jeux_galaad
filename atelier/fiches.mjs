import {chromium} from 'playwright-core';import fs from 'node:fs';
const b=await chromium.launch({channel:'chrome'});const dir='Claude-Eau/Fiches/';fs.mkdirSync(dir,{recursive:true})
try{const p=await b.newPage({viewport:{width:1500,height:1000}})
const shots=["Requin|Aiguilles courtes en rafale continue","Dauphins|Deux fuseaux alternés gauche et droite","Manta|Éventail de sept gouttes","Espadon|Lance comprimée après charge","Homard|Capsule lourde, éclatement radial","Anguille|Filament vers une seconde cible visible","Hippocampe|Trois perles espacées par rafale","Résonance|Un rebond, angle réfléchi","Éclipse|Disque annulaire guidé après charge"],ids=[5,0,1,2,6,8,10,7,9],grips=['Poignée arrière + garde-main sous les branchies','Un tentacule par pistolet · recul alterné','Poignée centrale + appui sous la raie','Crosse calée + support sous le fût long','Poignée basse + appui derrière les pinces','Poignée + manchon isolé avant','Poignée + support sous le cou','Poignée + socle du résonateur','Poignée + support derrière le disque']
const img=path=>'<img src="'+new URL('../'+path,import.meta.url).href+'">'
await p.goto(new URL('../Claude-Eau/CHOISIR.html',import.meta.url).href);
const css='<style>*{box-sizing:border-box}body{background:#071929;color:white;font:26px Arial;margin:0;padding:40px}h1{margin:0;color:#78ffed}div{display:flex;align-items:center;justify-content:space-around}img{object-fit:contain;max-width:48%;height:420px}footer{display:flex;justify-content:space-around}footer img{height:250px}p{color:#92dafa}main{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}article{background:#10304a;border-radius:20px;padding:20px}article img{height:140px}small{font-size:19px}</style>'
let all=''
for(const [i,v] of shots.entries()){
const [name,text]=v.split('|'),id=ids[i],gun=img('src/ui/icons/w'+id+'.webp'),pair='<div>'+gun+img('Claude-Eau/Tirs/'+name+'.png')+'</div>'
all+='<article><b>'+name+'</b>'+pair+'<small>'+text+'</small></article>'
await p.setContent(css+'<h1>0'+(i+1)+'　'+name+'</h1><p>'+text+'</p>'+pair+'<h3>'+grips[i]+'</h3>'+(id===7||id===9?'Modèle unique · géométrie procédurale dans src/game/relics.js':'<footer>'+gun+[1,2].map(n=>img('src/ui/icons/w'+id+'-'+n+'.webp')).join('')+'</footer>'))
await p.screenshot({path:dir+name+'.png'})
}
await p.setContent(css+'<h1>GRAVIPOULPE　/　09 TIRS À EAU</h1><br><main>'+all+'</main>')
await p.screenshot({path:'Claude-Eau/Arsenal.jpg',quality:96,fullPage:true})
}finally{await b.close()}
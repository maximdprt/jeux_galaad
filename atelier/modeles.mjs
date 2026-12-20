// Run from the repository with node atelier/modeles.mjs. Dimensions in metres.
import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {writeFile} from 'node:fs/promises';
globalThis.FileReader=class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
};
const V=T.Vector3,pi=Math.PI;
function mat(name,color,metalness=.35,roughness=.28,glow=0){
 const m=new T.MeshStandardMaterial({color,roughness,metalness,emissive:color,emissiveIntensity:glow});
 m.name=name; return m;
}
const brass=mat('Or brossé',0xffb661,.68),shell=mat('Ivoire',0xffedd5,.28),carbon=mat('Graphite',0x222235,.45),
 black=mat('Obsidienne',0x09081b,.06),cyan=mat('Plasma',0x26eaff,.08,.19,1.15),violet=mat('Améthyste',0x732ce0,.34),
 pink=mat('Bioluminescence',0xff58ed,.08,.2,.9),fire=mat('Couronne',0xff5211,.15,.25,1.25),amber=mat('Soleil',0xffb520,.15,.2,1.1),
 jade=mat('Jade',0x00a685,.46),dark=mat('Malachite',0x06565a,.44);
let root;
function group(name,x=0,y=0,z=0){
 const g=new T.Group();g.name=name;g.position.set(x,y,z);root.add(g);return g;
}
function mesh(g,name,geo,m,x=0,y=0,z=0){
 const o=new T.Mesh(geo,m);o.name=name;o.position.set(x,y,z);g.add(o);return o;
}
function orb(g,name,m,x,y,z,r,sy=1,sz=1){
 const o=mesh(g,name,new T.SphereGeometry(r,20,12),m,x,y,z);
 o.scale.set(1,sy,sz);return o;
}
function ring(g,name,m,x,y,z,r,t,rx=0,ry=0){
 const o=mesh(g,name,new T.TorusGeometry(r,t,8,36),m,x,y,z);o.rotation.set(rx,ry,0);return o;
}
function cord(g,name,m,pts,r){
 const path=new T.CatmullRomCurve3(pts.map(a=>new V(...a)));
 return mesh(g,name,new T.TubeGeometry(path,24,r,8),m);
}
function profile(g,name,m,points,depth,z=0){
 const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
 const geo=new T.ExtrudeGeometry(shape,{depth,bevelSegments:2,bevelThickness:.004,bevelSize:.004});
 return mesh(g,name,geo,m,0,0,z-depth/2);
}
function rod(g,name,m,a,b,r1,r2){
 const v=new V(...a),d=new V(...b).sub(v);
 const o=mesh(g,name,new T.CylinderGeometry(r2,r1,d.length(),20),m);
 o.position.copy(v).addScaledVector(d,.5);o.quaternion.setFromUnitVectors(new V(0,1,0),d.normalize());return o;
}
function base(name,finish){
 root=new T.Group();root.name=name;
 const g=group('Poignée');
 rod(g,'Paume',carbon,[0,0,0],[.058,-.19,0],.047,.042);
 for(let i=0;i<6;i++)ring(g,'Rainure',i===5?brass:black,.01+i*.009,-.037-i*.029,0,.044,.005,pi/2).rotation.z=.28;
 cord(g,'Arceau',brass,[[0,-.085,0],[-.07,-.09,0],[-.099,-.03,0]],.009);
 profile(g,'Carénage',finish,[[.048,.02],[.025,.057],[-.23,.083],[-.205,-.056],[-.01,-.025]],.082);
 rod(g,'Coupleur',carbon,[-.17,0,0],[-.275,0,0],.076,.105);
 for(let i=0;i<3;i++)ring(g,'Bague',i===1?finish:brass,-.19-i*.037,0,0,.081+i*.01,.01,0,pi/2);
 for(const side of [-1,1]){
  const z=.045*side;
  profile(g,'Insert',carbon,[[.012,.02],[-.032,.04],[-.16,.055],[-.16,-.024],[-.064,.003]],.006,z);
  for(let i=0;i<3;i++)rod(g,'Évent',brass,[-.085-i*.023,.01,z*1.2],[-.073-i*.023,.034,z*1.2],.004,.004);
 }
}
async function save(){
 const data=await new GLTFExporter().parseAsync(root,{binary:true});
 await writeFile(new URL(root.name+'.glb',import.meta.url),new Uint8Array(data));
}
base('01-Resonance',shell);
for(const s of [-1,1]){
 const arm=group(s>0?'Diapason haut':'Diapason bas');
 const p=[[-.232,.057],[-.337,.131],[-.44,.162],[-.735,.111],[-.85,.073],[-.439,.076],[-.345,.103],[-.255,.033]];
 profile(arm,'Lame',shell,p.map(([x,y])=>[x,y*s]),.066);
 for(const z of [-.038,.038]){
  cord(arm,'Nervure',brass,p.slice(0,5).map(([x,y])=>[x,s*y,z]),.005);
  profile(arm,'Prisme',brass,[[-.38,.118*s],[-.449,.15*s],[-.63,.118*s],[-.448,.135*s]],.005,z);
 }
 rod(arm,'Électrode',brass,[-.542,.1*s,0],[-.542,.066*s,0],.033,.02);
}
const gem=group('Résonateur',-.542);
mesh(gem,'Cristal',new T.OctahedronGeometry(.053),cyan);
ring(gem,'Orbite',cyan,0,0,0,.1,.002,pi/2);
ring(gem,'Champ',brass,0,0,0,.135,.002,pi/2);
await save();
base('02-Meduse',violet);
const bell=group('Ombrelle',-.44);
const glass=mat('Gel translucide',0xae61ff,.15,.18,.26);
glass.transparent=true;glass.opacity=.65;glass.doubleSided=true;glass.side=T.DoubleSide;
orb(bell,'Manteau',glass,0,0,0,.158,1.33,1.33);
orb(bell,'Cœur',pink,0,0,0,.085,1.43,1.43);
ring(bell,'Diadème',brass,0,0,0,.208,.011,0,pi/2);
for(let i=0;i<10;i++){
 const a=i*pi/5,y=Math.sin(a),z=Math.cos(a);
 cord(bell,'Côte',i%2?pink:violet,[[.15,.06*y,.06*z],[.05,.2*y,.2*z],[-.06,.2*y,.2*z],[-.115,.15*y,.15*z]],.008);
 orb(bell,'Perle',brass,0,.21*y,.21*z,.024);
 orb(bell,'Lueur',pink,0,.225*y,.225*z,.015);
}
for(let i=0;i<4;i++){
 const y=(i-1.5)*.084,z=(i%2?1:-1)*.056;
 const t=group('Filament '+(i+1),-.53,y,z);
 const pts=[[0,0,0],[-.08,y*.16,-z*.24],[-.19,-.043,z*.5],[-.32,.031,-z*.41],[-.406,.01,0]];
 cord(t,'Gaine',glass,pts,.013);cord(t,'Fibre',pink,pts,.006);
 orb(t,'Bouton',pink,-.406,.01,0,.015);
}
await save();
base('03-Eclipse',carbon);
for(const s of [-1,1]){
 const arc=group(s===1?'Croissant nord':'Croissant sud');
 const p=[[-.238,0],[-.284,.155],[-.366,.249],[-.324,.291],[-.46,.268],[-.594,.2],[-.693,.092],[-.539,.169],[-.413,.179],[-.337,.117],[-.307,0]];
 profile(arc,'Arc',carbon,p.map(([x,y])=>[x,y*s]),.056);
 for(const z of [-.034,.034]){
  profile(arc,'Couronne solaire',fire,[[-.397,.248],[-.482,.24],[-.604,.179],[-.68,.104],[-.536,.186],[-.446,.195]].map(([x,y])=>[x,y*s]),.006,z);
  cord(arc,'Liseré',brass,p.slice(3,7).map(([x,y])=>[x,y*s,z]),.005);
 }
 rod(arc,'Axe',brass,[-.493,.19*s,0],[-.493,.099*s,0],.01,.006);
 ring(arc,'Suspension',fire,-.493,.099*s,0,.044,.004,pi/2);
}
const core=group('Singularité',-.493);
orb(core,'Ombre',black,0,0,0,.06);
ring(core,'Horizon',fire,0,0,0,.064,.006);
for(let i=0;i<3;i++)ring(core,'Disque',i===1?amber:fire,0,0,0,.091+i*.026,.002,1.38,.12).rotation.order='YXZ';
await save();
base('04-Naja',dark);
for(let i=0;i<5;i++){
 const x=-.275-i*.063,y=.043*i-.006*i*i,r=.079+.009*i;
 const g=group('Vertèbre '+(i+1),x,y);
 rod(g,'Écaille',i%2?dark:jade,[.041,0,0],[-.056,0,0],r,r*.83);
 ring(g,'Joint',brass,.036,0,0,r,.005,0,pi/2);
 profile(g,'Crête',jade,[[-.047,r*.8],[.007,r*1.38],[.053,r*1.51],[.027,r*.78]],.02);
}
const head=group('Crâne');
profile(head,'Front',dark,[[-.48,.117],[-.599,.188],[-.77,.16],[-.83,.111],[-.81,.069],[-.676,.092],[-.552,.001]],.14);
profile(head,'Mandibule',jade,[[-.535,.06],[-.552,-.06],[-.81,-.15],[-.84,-.093],[-.62,-.064]],.105);
for(const s of [-1,1]){
 const z=.078*s;
 cord(head,'Sourcil',brass,[[-.806,.116,z],[-.71,.14,z],[-.638,.12,z],[-.551,.145,z]],.006);
 orb(head,'Œil',cyan,-.692,.121,z,.024,.52,.52);
 for(let i=0;i<3;i++){
  const x=-.795+i*.059;
  rod(head,'Croc',shell,[x,.092,.053*s],[x-.014,.002+i*.019,.053*s],.016,.001);
  rod(head,'Dent',shell,[x,-.099+i*.009,.036*s],[x-.007,-.048+i*.007,.036*s],.011,.001);
 }
}
orb(group('Venin'),'Sphère',amber,-.697,-.006,0,.049);
await save();

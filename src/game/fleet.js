import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadSkins,equippedSkin,chooseSkin} from './skins.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {creerReservoir} from './reservoir.js';
import {POISSONS,franche,kitPoisson,animerPoisson,brinsFronde} from './poissons.js';
// Copies web compressées (scripts/compress-models.mjs) : lod = héros légers, hd = héros détaillés, arsenal = 21 armes et 2 reliques.
const urls=import.meta.glob('../models/web/*/*.glb',{eager:true,query:'?url',import:'default'});
export const assets=new Map();
export async function loadFleet(){
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 await Promise.all(Object.entries(urls).map(async([file,url])=>{
   const model=await loader.loadAsync(url);
   // Blender bakes even static translations and scale into every frame.
   // Keep all rotations and any track that departs from its bind value.
   if(file.includes('/lod/'))for(const clip of model.animations){
     clip.tracks=clip.tracks.filter(track=>{
       const [name,prop]=track.name.split('.');
       if(prop!=='position'&&prop!=='scale')return true;
       const bind=model.scene.getObjectByName(name)?.[prop]?.toArray();
       return !bind||track.values.some((v,i)=>Math.abs(v-bind[i%3])>1e-5);
     });
   }
   // Preserve the painted palette in the cool ambient light of the arena.
   if(file.includes('/lod/'))model.scene.traverse(o=>{
     if(!o.isSkinnedMesh)return;
     const m=o.material;
     if(m.name==='Peau humide'||m.name==='Porcelaine'){
       m.onBeforeCompile=shader=>{
         shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
           'outgoingLight += diffuseColor.rgb * (0.25 + 0.26 * pow(1.0 - saturate(dot(normal,normalize(vViewPosition))), 3.0));\n#include <opaque_fragment>');
       };
     }
   });
   assets.set((file.includes('/hd/')?'HD':'')+file.split('/').pop().slice(0,-4),model);
 }));
}
/** Modèles Blender. Les armes 11 à 15 sont modelées dans poissons.js. */
export const species={0:'Dauphins',1:'Manta',2:'Espadon',5:'Requin',10:'Hippocampe'};
export const limits=[0,0,0];
let save={};
function refresh(){
 try{save=JSON.parse(localStorage.getItem('gp.arsenal')||'{}')||{}}catch{}
}
refresh();
window.addEventListener('storage',e=>{if(!e.key||e.key==='gp.arsenal')refresh()});
// Une seule sauvegarde de skins pour tout le jeu : celle de skins.js (le menu, le réseau et les deux vues la lisent).
export function progress(id){return loadSkins().points[id]||0}
export function skin(id){return equippedSkin(loadSkins(),id)}
function persist(){try{localStorage.setItem('gp.arsenal',JSON.stringify(save))}catch{}}
export function selectSkin(id,n){chooseSkin(loadSkins(),id,n)}
export function reward(id){
 if(!species[id])return;
 refresh();
 const kills=progress(id)+1;
 save[id]={kills,skin:skin(id)};persist();
 return null;
}
export {swimmer} from './poulpe.js';

/* ------------------------------------------------------------------ armes */

const files=species;
// Matière d'une arme : une colonne par finition (peau, métal, gomme, lumière, porcelaine), rangée dans l'UV par
// scripts/blender/outils.py. Rouge = vernis, vert = rugosité, bleu = métal, alpha = lueur.
let finishes;
function finishMap(){
 if(finishes)return finishes;
 const px=[[.75,.24,0,.05],[.45,.25,.62,.03],[.08,.6,0,.03],[.5,.2,.05,.95],[.8,.2,.08,.12],[0,1,0,0],[0,1,0,0],[0,1,0,0]];
 finishes=new T.DataTexture(new Uint8Array(px.flat().map(v=>Math.round(v*255))),8,1);
 finishes.needsUpdate=true;
 return finishes;
}
const weaponMats={};
/** Peinture qui gicle sur l'arme tenue en vue FPS : elle se tache à force de tirer, puis sèche. */
export const PEINTURE={uTache:{value:0},uPeinture:{value:new T.Color('#ff6a1f')}};
const TACHES=`{ // taches rondes, cerclées, plus nombreuses vers la bouche
   vec3 q=vPeint*17.;float a=bruitP(q)*.62+bruitP(q*2.3+4.)*.38-vPeint.z*.12,s=mix(.96,.6,uTache);
   float k=smoothstep(s,s+.025,a),b=k*(1.-smoothstep(s+.03,s+.09,a));
   diffuseColor.rgb=mix(diffuseColor.rgb,uPeinture*(1.+b*.5),k);}
`;
function weaponMaterial(fps){
 const key=fps?'fps':'loin';
 if(weaponMats[key])return weaponMats[key];
 const map=finishMap(),Kind=fps?T.MeshPhysicalMaterial:T.MeshStandardMaterial;
 const m=new Kind({vertexColors:true,roughness:1,metalness:1,roughnessMap:map,metalnessMap:map});
 if(fps){m.clearcoat=1;m.clearcoatMap=map;m.clearcoatRoughness=.12;m.envMapIntensity=1.15}
 m.name='Arme '+key;
 m.onBeforeCompile=shader=>{
   if(fps){
     Object.assign(shader.uniforms,PEINTURE);
     shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vPeint;').replace('#include <begin_vertex>','#include <begin_vertex>\nvPeint=position;');
     shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vPeint;uniform float uTache;uniform vec3 uPeinture;
float hP(vec3 p){return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.5);}
float bruitP(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hP(i),hP(i+vec3(1,0,0)),f.x),mix(hP(i+vec3(0,1,0)),hP(i+vec3(1,1,0)),f.x),f.y),mix(mix(hP(i+vec3(0,0,1)),hP(i+vec3(1,0,1)),f.x),mix(hP(i+vec3(0,1,1)),hP(i+1.),f.x),f.y),f.z);}`)
       .replace('#include <roughnessmap_fragment>',TACHES+'#include <roughnessmap_fragment>');
   }
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     {
       float lueur=texture2D(roughnessMap,vRoughnessMapUv).a;
       float bord=pow(1.0-saturate(dot(normal,normalize(vViewPosition))),3.0);
       totalEmissiveRadiance+=diffuseColor.rgb*(lueur*1.35+.16)+vec3(.10,.42,.55)*bord*.45;
       ${fps?'float eclat=dot(normalize(normal),normalize(vec3(-.32,.82,.46)));totalEmissiveRadiance+=vec3(.3)*smoothstep(.972,.982,eclat);':''}
     }`);
 };
 m.customProgramCacheKey=()=>'arme-peinte-'+key;
 return weaponMats[key]=m;
}
/** Gelée des pièces translucides (Méduse) : on devine l'intérieur, les bords restent denses et clairs. */
function gelMaterial(fps){
 if(weaponMats['gel'+fps])return weaponMats['gel'+fps];
 const m=new T.MeshStandardMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,roughness:.14,metalness:0,envMapIntensity:fps?1.3:.8,depthWrite:false});
 m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     float bordG=pow(1.0-abs(dot(normal,normalize(vViewPosition))),1.7);
     totalEmissiveRadiance+=diffuseColor.rgb*(.3+bordG*.75);
     diffuseColor.a=clamp(.5+bordG*.62,0.,1.);`);};
 m.customProgramCacheKey=()=>'arme-gelee';
 return weaponMats['gel'+fps]=m;
}
/** Coquille du Nautile : rayures en éventail autour de l'enroulement, tracées au pixel (nettes de près comme de loin). */
function coqueMaterial(key,c,spire,fps){
 key+=spire+fps;
 if(weaponMats[key])return weaponMats[key];
 const base=weaponMaterial(fps),m=base.clone(),lin=h=>franche(new T.Color(h));
 m.onBeforeCompile=shader=>{
   base.onBeforeCompile(shader);
   Object.assign(shader.uniforms,{uA:{value:lin(c.a)},uB:{value:lin(c.b)},uHub:{value:new T.Vector2(...c.hub)}});
   shader.vertexShader=shader.vertexShader.replace('void main() {','varying vec3 vCoque;\nvoid main() {vCoque=position;');
   shader.fragmentShader=shader.fragmentShader.replace('void main() {','varying vec3 vCoque;uniform vec3 uA,uB;uniform vec2 uHub;\nvoid main() {').replace('#include <color_fragment>',`
     {vec3 q=vCoque/${c.taille.toFixed(3)};float dy=q.y-uHub.x/${c.taille.toFixed(3)},dz=-(q.z-uHub.y/${c.taille.toFixed(3)}),r=length(vec2(dy,dz));
      float s=sin(atan(dy,dz)*${spire?'10.':'13.'}+log(r+.02)*3.4),f=.07+fwidth(s);
      float k=smoothstep(-f,f,s);
      ${spire?'':'float v=clamp(((-q.z-.055)*5.+(q.y+.215)*3.2)*3.,0.,1.);k=mix(k,smoothstep(.72-f,.72+f,s)*.75,v);'}
      diffuseColor.rgb=mix(uB,uA,k)*(1.-.16*(1.-smoothstep(0.,.35,abs(s))));}`);
 };
 m.customProgramCacheKey=()=>'arme-coque-'+spire+!!fps;
 return weaponMats[key]=m;
}
/** Pièce GLB quantifiée -> géométrie en mètres, centrée sur son pivot (relu dans les extras). */
function piece(node){
 const src=node.geometry,n=src.attributes.position.count,geo=new T.BufferGeometry();
 node.updateMatrix();
 const pos=src.attributes.position.clone(),out=new Float32Array(n*3),v=new T.Vector3();
 const nor=new Float32Array(n*3),col=new Uint8Array(n*4),uv=new Float32Array(n*2),pivot=node.userData.pivot||[0,0,0];
 for(let i=0;i<n;i++){
   v.fromBufferAttribute(pos,i).applyMatrix4(node.matrix).toArray(out,i*3);
   for(let k=0;k<3;k++)out[i*3+k]-=pivot[k];
   v.fromBufferAttribute(src.attributes.normal,i).normalize().toArray(nor,i*3);
   const c=src.attributes.color;
   col.set([c.getX(i)*255,c.getY(i)*255,c.getZ(i)*255,255],i*4);
   uv[i*2]=src.attributes.uv.getX(i);uv[i*2+1]=.5;
 }
 geo.setAttribute('position',new T.BufferAttribute(out,3));
 geo.setAttribute('normal',new T.BufferAttribute(nor,3));
 geo.setAttribute('color',new T.BufferAttribute(col,4,true));
 geo.setAttribute('uv',new T.BufferAttribute(uv,2));
 geo.setIndex(src.index.clone());
 return {geo,pivot};
}
const kits=new Map();
/** Pièces et repères d'un modèle, préparés une fois : séparées en vue FPS, fondues en un maillage au loin. */
function kit(name){
 if(kits.has(name))return kits.get(name);
 if(name.startsWith('poisson-')){const [,t,n,loin]=name.split('-'),k=kitPoisson(+t,+n,!!loin);kits.set(name,k);return k}
 const a=assets.get(name);
 if(!a)return null;
 const k={pieces:{},marks:{}};
 for(const node of a.scene.children){
   if(node.isMesh)k.pieces[node.name.replace(/[._]?\d+$/,'')]=piece(node);
   else k.marks[node.name]={pos:node.position.clone(),...node.userData};
 }
 const parts=Object.values(k.pieces).map(({geo,pivot})=>geo.clone().translate(...pivot));
 k.fused=mergeGeometries(parts);
 kits.set(name,k);
 return k;
}
function mark(parent,name,m){
 const o=new T.Object3D();o.name=name;o.position.copy(m.pos);
 if(m.axe)o.quaternion.setFromUnitVectors(UP,new T.Vector3(...m.axe)); // +Y du repère = axe de la poignée
 o.userData.rayon=m.rayon||.045;
 parent.add(o);return o;
}
const UP=new T.Vector3(0,1,0);
/** Une arme complète (ou un pistolet des Dauphins). */
function build(name,fps){
 const k=kit(name),g=new T.Group(),parts={};
 if(fps||!k.fused)for(const [n,{geo,pivot}] of Object.entries(k.pieces)){
   const m=parts[n]=new T.Mesh(geo,n.startsWith('Gelee')?gelMaterial(!!fps):n.startsWith('Coquille')?coqueMaterial(name.replace('-loin',''),k.coquille,n==='CoquilleSpire',!!fps):weaponMaterial(fps));
   if(n.startsWith('Gelee'))m.renderOrder=3;
   m.name=n;m.position.fromArray(pivot);m.userData.pivot=pivot;g.add(m);
 }else{const m=new T.Mesh(k.fused,weaponMaterial(false));m.name='Arme';g.add(m)}
 if(k.brins){parts.Brins=brinsFronde(k.brins);g.add(parts.Brins)}
 const tank=creerReservoir(k.marks.Reservoir,fps);
 for(const m of [tank.eau,tank.verre])if(m){m.position.copy(k.marks.Reservoir.pos);if(k.marks.Reservoir.travers)m.rotation.y=Math.PI/2;g.add(m)}
 const gripRear=mark(g,'gripRear',k.marks.GripRear),muzzle=mark(g,'muzzle',k.marks.Muzzle);
 const gripFront=k.marks.GripFront?mark(g,'gripFront',k.marks.GripFront):null;
 return {g,parts,tank,gripRear,gripFront,muzzle,embout:k.marks.Embout?mark(g,'embout',k.marks.Embout):null};
}
/**
 * Arme Blender d'un type, ou null si le modèle manque.
 * userData : gripRear, gripFront, muzzle (Object3D, +Y le long de la poignée), muzzles, setPressure(0..1), parts,
 * animate(dt,t,charge,kick). Dauphins : pistolets[0] à droite, pistolets[1] à gauche, gripFront = poignée de gauche.
 */
export function marine(id,n=0,fps=false){
 const poisson=POISSONS[id],name=poisson?`poisson-${id}-${n}${fps?'':'-loin'}`:files[id]+'-'+(species[id]?'ABC'[n]:'A');
 if(!poisson&&!assets.has(name))return null;
 const impulse=({0:.028,1:.034,2:.053,5:.019,10:.022,11:.03,12:.016,13:.05,14:.04,15:.014})[id];
 const g=new T.Group();g.name=name;
 const guns=[build(name,fps)];
 if(id===0){guns.push(build(name,fps));guns[1].g.position.x=-.86}
 for(const w of guns)g.add(w.g);
 const [main,twin]=guns,water=main.tank.eau;
 let level=1,sloshing=0,spin=0;const etat={};
 g.userData={marine:true,skin:n,muzzle:main.muzzle,muzzles:guns.map(w=>w.muzzle),gripRear:main.gripRear,gripFront:twin?twin.gripRear:main.gripFront,
 embout:main.embout,pistolets:twin?guns.map(w=>w.g):null,guns,parts:main.parts,tanks:guns.map(w=>w.tank),
 ink:water,inkMats:[],ownMats:guns.map(w=>w.tank.eau.material),
 grips:[{pos:main.gripRear.position.clone(),axis:UP.clone().applyQuaternion(main.gripRear.quaternion)}],
 /** Couleur d'équipe : la peinture du réservoir. */
 setCouleur(hex){const c=new T.Color(hex);for(const w of guns)w.tank.couleur(c)},
 setPressure(p){
   if(Math.abs(p-level)>.0005)sloshing=Math.min(1,sloshing+Math.abs(p-level)*4);
   level=etat.niveau=p;for(const w of guns)w.tank.niveau(p);
 },
 animate(dt,t,charge=0,kick=0,slope=0){
   sloshing*=Math.exp(-dt*3);spin+=dt*(1.6+charge*9);
   for(const w of guns){
     w.tank.animer(dt,Math.min(1,sloshing+kick*.6),slope);
     if(id===15)w.tank.niveau(.1+.86*charge); // la cuve montre ce qu'il a bu, et se vide en tirant
     if(poisson)animerPoisson(id,w.parts,etat,dt,t,charge,kick);
   }
   if(fps)return; // la vue FPS a son propre ressort de recul
   guns.forEach((w,i)=>{
     const pulse=kick*impulse;
     if(id===14){w.g.rotation.x=-Math.min(1,kick)*.95;w.g.position.z=-Math.min(1,kick)*.1;return} // le seau bascule autour de l'anse
     w.g.position.z=pulse;w.g.rotation.x=pulse*(1.16-.58*Math.cos(kick*5));
   });
 }};
 return g;
}

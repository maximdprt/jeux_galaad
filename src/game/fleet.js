import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {loadSkins,equippedSkin,chooseSkin} from './skins.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {creerReservoir} from './reservoir.js';
// Copies web compressées (scripts/compress-models.mjs) : lod = héros légers, hd = héros détaillés, arsenal = 21 armes et 2 reliques.
const urls=import.meta.glob('../models/web/*/*.glb',{eager:true,query:'?url',import:'default'});
const assets=new Map();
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
export const species={0:'Dauphins',1:'Manta',2:'Espadon',5:'Requin',6:'Homard',8:'Anguille',10:'Hippocampe'};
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
export function swimmer(id){
 const name=['Volt','Perle','Atlas','Nimbus','Raja'][id],a=assets.get(name);
 if(!a)return null;
 const root=clone(a.scene);
 root.rotation.y=Math.PI;root.position.y=-.55;
 // Both exports share the same rig. Swap buffers without restarting the action.
 const detailed=new Map(),parts=[];
 assets.get('HD'+name)?.scene.traverse(o=>{
   if(o.isSkinnedMesh)detailed.set(o.material.name,o.geometry);
 });
 root.traverse(o=>{
   if(!o.isSkinnedMesh)return;
   o.frustumCulled=false;
   const high=detailed.get(o.material.name);
   if(high)parts.push({mesh:o,low:o.geometry,high});
 });
 let close=false;
 function setDistance(d){
   const next=d<(close?14:11);
   if(next===close)return;
   close=next;
   for(const p of parts)p.mesh.geometry=close?p.high:p.low;
 }
 const arms=[];
 root.traverse(bone=>{
   if(!bone.isBone||!bone.name.startsWith('Bras'))return;
   const digits=bone.name.match(/(\d)\.?(\d)$/);
   if(digits)arms.push({bone,base:bone.quaternion.clone(),side:bone.name.includes('L')?-1:1,
     arm:+digits[1],joint:+digits[2]});
 });
 // These rigs play one looping Blender action. Sample its original interpolants
 // directly so the animated tentacles only write one final quaternion per joint.
 const clip=a.animations[0],bases=new Map(arms.map(a=>[a.bone,a.base]));
 const bindings=clip.tracks.map(track=>{
   const {nodeName,propertyName}=T.PropertyBinding.parseTrackName(track.name);
   const bone=root.getObjectByName(nodeName);
   const target=propertyName==='quaternion'&&bases.has(bone)?bases.get(bone):bone[propertyName];
   return {target,sampler:track.createInterpolant()};
 });
 let phase=0,clock=0;
 const tempo=[1.17,.92,.78,1.05,.96][id];
 let reach=0,flight=0;
 const delta=new T.Quaternion(),euler=new T.Euler();
 function animate(dt,move,air,kick,slide,strafe,hook){
   phase+=dt*(3.3+move*8)*tempo;
   const blend=1-Math.exp(-dt*17);
   reach+=(hook-reach)*blend;flight+=(air-flight)*blend;
   clock=(clock+dt*(.82+move*.9))%clip.duration;
   for(const b of bindings)b.target.fromArray(b.sampler.evaluate(clock));
   for(const a of arms){
     const {bone,base,side,joint,arm}=a;

     const cycle=phase+arm*1.52+side*1.25-joint*.64;
     const wave=Math.sin(cycle);
     const lift=wave*(.032+move*(.083+joint*.018))+flight*(.09-joint*.028)+slide*.078;
     const curl=arm===3?kick*(.16-joint*.027)+(side<0?reach*.12:0):wave*flight*.045;
     euler.set(lift-curl,side*(Math.cos(cycle)*move*.085+slide*.035),strafe*.043+side*curl);
     bone.quaternion.multiplyQuaternions(base,delta.setFromEuler(euler));
   }
 }

 return {root,arms,animate,setDistance,dispose(){root.removeFromParent();const seen=new Set();root.traverse(o=>{if(o.skeleton&&!seen.has(o.skeleton)){seen.add(o.skeleton);o.skeleton.dispose()}})}};
}

/* ------------------------------------------------------------------ armes */

const files={...species,7:'Resonance',9:'Eclipse'};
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
function weaponMaterial(fps){
 const key=fps?'fps':'loin';
 if(weaponMats[key])return weaponMats[key];
 const map=finishMap(),Kind=fps?T.MeshPhysicalMaterial:T.MeshStandardMaterial;
 const m=new Kind({vertexColors:true,roughness:1,metalness:1,roughnessMap:map,metalnessMap:map});
 if(fps){m.clearcoat=1;m.clearcoatMap=map;m.clearcoatRoughness=.12;m.envMapIntensity=1.15}
 m.name='Arme '+key;
 m.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
     {
       float lueur=texture2D(roughnessMap,vRoughnessMapUv).a;
       float bord=pow(1.0-saturate(dot(normal,normalize(vViewPosition))),3.0);
       totalEmissiveRadiance+=diffuseColor.rgb*(lueur*1.35+.16)+vec3(.10,.42,.55)*bord*.45;
     }`);
 };
 m.customProgramCacheKey=()=>'arme-'+key;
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
 if(fps)for(const [n,{geo,pivot}] of Object.entries(k.pieces)){
   const m=parts[n]=new T.Mesh(geo,weaponMaterial(true));
   m.name=n;m.position.fromArray(pivot);m.userData.pivot=pivot;g.add(m);
 }else{const m=new T.Mesh(k.fused,weaponMaterial(false));m.name='Arme';g.add(m)}
 const tank=creerReservoir(k.marks.Reservoir,fps);
 for(const m of [tank.eau,tank.verre])if(m){m.position.copy(k.marks.Reservoir.pos);g.add(m)}
 const gripRear=mark(g,'gripRear',k.marks.GripRear),muzzle=mark(g,'muzzle',k.marks.Muzzle);
 const gripFront=k.marks.GripFront?mark(g,'gripFront',k.marks.GripFront):null;
 return {g,parts,tank,gripRear,gripFront,muzzle};
}
/**
 * Arme Blender d'un type, ou null si le modèle manque.
 * userData : gripRear, gripFront, muzzle (Object3D, +Y le long de la poignée), muzzles, setPressure(0..1), parts,
 * animate(dt,t,charge,kick). Dauphins : pistolets[0] à droite, pistolets[1] à gauche, gripFront = poignée de gauche.
 */
export function marine(id,n=0,fps=false){
 const name=files[id]+'-'+(species[id]?'ABC'[n]:'A');
 if(!assets.has(name))return null;
 const impulse=({0:.028,1:.034,2:.053,5:.019,6:.045,8:.024,10:.022,7:.028,9:.048})[id];
 const g=new T.Group();g.name=name;
 const guns=[build(name,fps)];
 if(id===0){guns.push(build(name,fps));guns[1].g.position.x=-.86}
 for(const w of guns)g.add(w.g);
 const [main,twin]=guns,water=main.tank.eau;
 let level=1,sloshing=0,spin=0;
 g.userData={marine:true,skin:n,muzzle:main.muzzle,muzzles:guns.map(w=>w.muzzle),gripRear:main.gripRear,gripFront:twin?twin.gripRear:main.gripFront,
 pistolets:twin?guns.map(w=>w.g):null,guns,parts:main.parts,tanks:guns.map(w=>w.tank),
 ink:water,inkMats:[],ownMats:guns.map(w=>w.tank.eau.material),
 grips:[{pos:main.gripRear.position.clone(),axis:UP.clone().applyQuaternion(main.gripRear.quaternion)}],
 setPressure(p){
   if(Math.abs(p-level)>.0005)sloshing=Math.min(1,sloshing+Math.abs(p-level)*4);
   level=p;for(const w of guns)w.tank.niveau(p);
 },
 animate(dt,t,charge=0,kick=0,slope=0){
   sloshing*=Math.exp(-dt*3);spin+=dt*(1.6+charge*9);
   for(const w of guns){
     w.tank.animer(dt,Math.min(1,sloshing+kick*.6),slope);
     const core=w.parts.Coeur;
     if(core){core.rotation.y=spin;core.rotation.x=id===9?.2*Math.sin(t*2):0;core.scale.setScalar(1+charge*.42+.04*Math.sin(t*6)+kick*.18)}
   }
   if(fps)return; // la vue FPS a son propre ressort de recul
   guns.forEach((w,i)=>{
     const pulse=kick*impulse;
     w.g.position.z=pulse;w.g.rotation.x=pulse*(1.16-.58*Math.cos(kick*5));
   });
 }};
 return g;
}

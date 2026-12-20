import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {loadSkins,equippedSkin,chooseSkin} from './skins.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
// Copies web compressées (scripts/compress-models.mjs) : lod = héros légers, hd = héros détaillés, arsenal = 21 armes.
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
export function marine(id,n=0,fps=false){
 const a=assets.get(species[id]+'-'+'ABC'[n]);
 if(!a)return null;
 const impulse=({0:.028,1:.034,2:.053,5:.019,6:.045,8:.024,10:.022})[id];
 const g=new T.Group(),model=a.scene.clone();
 g.add(model);
 const muzzle=new T.Object3D(),ink=new T.Mesh(new T.SphereGeometry(.012,8,6),new T.MeshBasicMaterial({color:0x7dffff}));
 ink.position.set(0,.028,.118);
 g.add(ink);
 const [len,y]=({0:[n===1?.69:.58,.102],1:[.6,.05],2:[.98,.07],5:[.66,.046],6:[.67,.062],8:[.61,.056],10:[.71,.168]})[id];
 muzzle.position.set(0,y,-len);
 let second;
 if(id===0){second=model.clone();second.position.x=fps?-.84:-.86;g.add(second)}
 g.userData={marine:true,skin:n,muzzle,ink,inkMats:[],ownMats:[ink.material],grips:[{pos:new T.Vector3(0,-.09,.025),axis:new T.Vector3(0,1,-.28).normalize()}],
 animate(dt,t,charge,kick){
   const pulse=kick*impulse;
   model.position.z=pulse;
   model.rotation.x=pulse*(1.16-.58*Math.cos(kick*5));
   model.rotation.z=pulse*.38;
   if(second){second.position.z=.009*Math.sin(t*5)-pulse;second.rotation.x=model.rotation.x}
 }};
 return g;
}

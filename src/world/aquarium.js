import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {mulberry32} from '../util/math.js';
export function aquarium(arena,X,Z){
 const root=arena.root,rng=mulberry32(arena.map.music*29),accent=arena.map.accent;
 const bed=new T.Mesh(new T.PlaneGeometry(X*2,Z*2),new T.MeshStandardMaterial({color:0x138fa8,roughness:.7}));
 bed.rotation.x=-Math.PI/2;bed.position.y=-5;root.add(bed);
 const dummy=new T.Object3D(),color=new T.Color();
 function group(geo,n){
   const o=new T.InstancedMesh(geo,new T.MeshStandardMaterial({roughness:.42}),n);
   root.add(o);return o;
 }
 const reef=group(new T.IcosahedronGeometry(1,1),480);
 for(let i=0;i<480;i++){
   const k=i>>3,a=i%8*.785;
   dummy.position.set((k%8-3.5)*11+Math.cos(a)*1.5,-4.8,(Math.floor(k/8)-3)*13+Math.sin(a)*1.5);
   dummy.scale.set(.4+rng(),.5+rng()*2,.45+rng());
   dummy.rotation.set(Math.sin(a)*.5,0,-Math.cos(a)*.5);dummy.updateMatrix();
   reef.setMatrixAt(i,dummy.matrix);reef.setColorAt(i,color.set([accent,0x08798e,0xff7660,0x26dfc6][i%4]));
 }
 const body=new T.SphereGeometry(1,10,6).scale(.49,.22,.115);
 const tail=new T.ConeGeometry(.22,.38,4).rotateZ(-Math.PI/2).translate(-.49,0,0);
 const fish=group(mergeGeometries([body,tail]),240);
 fish.frustumCulled=false;
 const data=Array.from({length:240},(_,i)=>{
   fish.setColorAt(i,color.set([0xffce36,0x27deff,0xff7137,0xf6ffff][(i>>3)%4]));
   return [rng()*6,rng()*6,rng()*1.8,.65+rng()*.55];
 });
 let last=-1;
 return t=>{
   if(t-last<.033&&t>=last)return;last=t;
   for(let i=0;i<data.length;i++){
     const [a,b,y,s]=data[i],k=i>>3,dir=k%2?1:-1;
     dummy.position.set(dir*((k*17+t*1.9+a)%(2*X-3)-X+1.5),-1.25-y+.13*Math.sin(t*2+a),((k*23)%(2*Z-10))-Z+3+b+Math.sin(t*.58+k));
     dummy.rotation.set(0,(dir<0?Math.PI:0)+.18*Math.sin(t*6+b),0);
     dummy.scale.setScalar(s);dummy.updateMatrix();fish.setMatrixAt(i,dummy.matrix);
   }
   fish.instanceMatrix.needsUpdate=true;
 };
}
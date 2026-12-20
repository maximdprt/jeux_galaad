import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {writeFile,mkdir} from 'node:fs/promises';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const p=await browser.newPage();
 p.on('pageerror',e=>console.error(e.message));
 await p.goto(server.resolvedUrls.local[0]+'?qa');
 await p.waitForFunction(()=>window.__game);
 const icons=await p.evaluate(async()=>{
 const g=window.__game;
 g.renderer.setAnimationLoop(null);
 const {OctopusModel}=await import('/src/game/octopusModel.js');
 const {WEAPON_MESH_BY_TYPE}=await import('/src/game/weaponMeshes.js');
 const {CREW}=await import('/src/game/crew.js');
 const T=await import('/node_modules/three/build/three.module.js');
 const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
 r.toneMapping=T.ACESFilmicToneMapping;
 const scene=new T.Scene(),l=new T.DirectionalLight(0xfff3e8,3),rim=new T.DirectionalLight(0x99ccff,4);
 l.position.set(1,3,-4);rim.position.set(-1,1,1);
 scene.add(l,rim,new T.HemisphereLight(0xffffff,0x809cff,1.35));
 scene.environment=g.scene.environment;
 const out={};
 const {marine,species}=await import('/src/game/fleet.js');
 for(const i of [8,10,0,1,2,5,6])for(let n=0;n<3;n++){
 const w=marine(i,n);
 if(i===0)w.remove(w.children[2]);
 const bounds=new T.Box3().setFromObject(w);
 w.position.sub(bounds.getCenter(new T.Vector3()));
 scene.add(w);
 const sz=bounds.getSize(new T.Vector3());
 const d=Math.max(sz.z*.56,sz.y*.88,i===1?.62:0);
 const cam=new T.OrthographicCamera(-d,d,d*.61,-d*.61,.01,12);
 cam.position.set(4,i===1?2.45:.73,i===1?-2.65:-.98);cam.lookAt(0,0,0);cam.updateMatrixWorld();
 const projected=new T.Box3(),pt=new T.Vector3(),mat=new T.Matrix4();
 w.updateMatrixWorld(true);
 w.traverse(o=>{
   if(!o.isMesh)return;
   mat.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld);
   const v=o.geometry.attributes.position;
   for(let j=0;j<v.count;j++)projected.expandByPoint(pt.fromBufferAttribute(v,j).applyMatrix4(mat));
 });
 const center=projected.getCenter(pt).clone(),size=projected.getSize(pt);
 const half=Math.max(size.x/2,size.y/.61/2)*1.075;
 cam.left=center.x-half;cam.right=center.x+half;
 cam.top=center.y+half*.61;cam.bottom=center.y-half*.61;cam.updateProjectionMatrix();
 r.setSize(1104,672);r.render(scene,cam);
 const canvas=document.createElement("canvas");canvas.width=552;canvas.height=336;canvas.getContext("2d").drawImage(r.domElement,0,0,552,336);
 out['w'+i+(n?'-'+n:'')]=canvas.toDataURL('image/webp',.97);
 scene.remove(w);
 }
 return out;
 });
 await mkdir('src/ui/icons',{recursive:true});
 for(const [k,v] of Object.entries(icons))await writeFile('src/ui/icons/'+k+'.webp',Buffer.from(v.split(',')[1],'base64'));
} finally {await browser.close();await server.close()}

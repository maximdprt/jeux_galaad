// Vignettes du menu à partir des vrais modèles : node qa/icons.mjs
// src/ui/icons/w<type>[-<skin>].webp (552 x 336, celles que ui.js affiche) et src/ui/skins/<famille>-<skin>.webp (320 x 150, repli).
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist']});
try {
 const p=await browser.newPage();
 p.setDefaultTimeout(200000);
 p.on('pageerror',e=>console.error(e.message));
 await p.goto(server.resolvedUrls.local[0]+'?qa');
 await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
 const icons=await p.evaluate(async(ONLY)=>{
 const g=window.__game;
 g.renderer.setAnimationLoop(null);
 const T=await import('/@id/three');
 const {RoomEnvironment}=await import('/@id/three/examples/jsm/environments/RoomEnvironment.js');
 const {marine,species}=await import('/src/game/fleet.js');
 const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
 r.toneMapping=T.ACESFilmicToneMapping;
 const scene=new T.Scene(),l=new T.DirectionalLight(0xfff3e8,2.1),rim=new T.DirectionalLight(0x6fe0ff,2.6);
 l.position.set(2,3,-1);rim.position.set(-1,1.4,1);
 scene.add(l,rim,new T.HemisphereLight(0xffffff,0x5c86d8,.45));
 scene.environment=new T.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture;
 scene.environmentIntensity=.36;
 const out={},pt=new T.Vector3(),mat=new T.Matrix4();
 for(const i of ONLY.length?ONLY:[5,0,1,2,10,11,12,13,14,15])for(let n=0;n<3;n++){
 const w=marine(i,n,true);
 if(i===0)w.remove(w.userData.pistolets[1]);
 w.userData.setPressure(.72);for(let k=0;k<20;k++)w.userData.animate(.05,1.3,i===15?.62:0);
 const face=i===11||i===12;if(i===11)w.rotation.set(0,0,-.95); // armes qui se regardent de face
 w.updateMatrixWorld(true);
 const center=new T.Box3().setFromObject(w).getCenter(new T.Vector3());
 w.position.sub(center);
 scene.add(w);w.updateMatrixWorld(true);
 for(const [W,H,name] of [[552,336,'icons/w'+i+(n?'-'+n:'')],...(species[i]?[[320,150,'skins/'+species[i].toLowerCase()+'-'+n]]:[])]){
 const cam=new T.OrthographicCamera(-1,1,1,-1,.01,12),ratio=H/W;
 if(face)cam.position.set(-.9,.7,4);else cam.position.set(4,i===1?2.45:.73,i===1?-2.65:-.98);cam.lookAt(0,0,0);cam.updateMatrixWorld();
 const seen=new T.Box3();
 w.traverse(o=>{
   if(!o.isMesh)return;
   mat.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld);
   const v=o.geometry.attributes.position;
   for(let j=0;j<v.count;j++)seen.expandByPoint(pt.fromBufferAttribute(v,j).applyMatrix4(mat));
 });
 const c=seen.getCenter(new T.Vector3()),s=seen.getSize(pt),half=Math.max(s.x/2,s.y/ratio/2)*1.075;
 cam.left=c.x-half;cam.right=c.x+half;cam.top=c.y+half*ratio;cam.bottom=c.y-half*ratio;cam.updateProjectionMatrix();
 r.setSize(W*2,H*2);r.render(scene,cam);
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 const x=canvas.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(r.domElement,0,0,W,H);
 out[name]=canvas.toDataURL('image/webp',.9);
 }
 scene.remove(w);
 }
 return out;
 },process.argv.slice(2).map(Number)); // node qa/icons.mjs 11 12 : seulement ces armes
 for(const [k,v] of Object.entries(icons))await writeFile('src/ui/'+k+'.webp',Buffer.from(v.split(',')[1],'base64'));
 console.log(Object.keys(icons).length,'vignettes');
} finally {await browser.close();await server.close()}

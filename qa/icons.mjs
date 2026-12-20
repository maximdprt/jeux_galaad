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
 for(let i=0;i<5;i++){
 const c=new OctopusModel(CREW[i][1],'',0);
 c.setHero(i);scene.add(c.head);
 const cam=new T.OrthographicCamera(-.716,.716,.84,-.59,.01,12);
 cam.position.set(.9,.65,-4);cam.lookAt(0,0,0);
 r.setSize(220,220);r.render(scene,cam);
 out['p'+i]=r.domElement.toDataURL('image/webp',.94);
 scene.remove(c.head);
 }
 for(const i of [7,8,9,10,0,1,2,5,6]){
 const w=WEAPON_MESH_BY_TYPE[i](new T.Color('#ff8524'));
 const bounds=new T.Box3().setFromObject(w);
 w.position.sub(bounds.getCenter(new T.Vector3()));
 scene.add(w);
 const sz=bounds.getSize(new T.Vector3());
 const d=Math.max(sz.z*.56,sz.y*.88);
 const cam=new T.OrthographicCamera(-d,d,d*.61,-d*.61,.01,12);
 cam.position.set(-4,.85,-.7);cam.lookAt(0,0,0);
 r.setSize(368,224);r.render(scene,cam);
 out['w'+i]=r.domElement.toDataURL('image/webp',.94);
 scene.remove(w);
 }
 return out;
 });
 await mkdir('src/ui/icons',{recursive:true});
 for(const [k,v] of Object.entries(icons))await writeFile('src/ui/icons/'+k+'.webp',Buffer.from(v.split(',')[1],'base64'));
} finally {await browser.close();await server.close()}

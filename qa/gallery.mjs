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
 const T=await import('/node_modules/three/build/three.module.js');
 const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
 r.toneMapping=T.ACESFilmicToneMapping;
 const scene=new T.Scene(),l=new T.DirectionalLight(0xfff3e8,3),rim=new T.DirectionalLight(0x99ccff,4);
 l.position.set(1,3,-4);rim.position.set(-1,1,1);
 scene.add(l,rim,new T.HemisphereLight(0xffffff,0x809cff,1.35));
 scene.environment=g.scene.environment;
 const {swimmer,species}=await import('/src/game/fleet.js');
 const sheet=document.createElement('canvas');sheet.width=2000;sheet.height=2520;
 const ctx=sheet.getContext('2d');
 const grad=ctx.createLinearGradient(0,0,500,2520);grad.addColorStop(0,'#103950');grad.addColorStop(1,'#060f22');
 ctx.fillStyle=grad;ctx.fillRect(0,0,2000,2520);
 function label(s,x,y,size,c='#fff',align='center'){
   ctx.fillStyle=c;ctx.font='900 '+size+'px Arial';ctx.textAlign=align;ctx.fillText(s,x,y);
 }
 label('GRAVIPOULPE',55,100,76,'#fff','left');
 label('ÉQUIPAGE   /   ARSENAL     +     3D',1940,96,32,'#60fff1','right');
 r.setSize(1104,920);
 for(const [i,name] of ['Volt','Perle','Atlas','Nimbus','Raja'].entries()){
   const a=swimmer(i);a.setDistance(1);a.animate(.016);a.root.quaternion.identity();a.root.position.set(0,0,0);a.root.scale.setScalar(1);
   scene.add(a.root);
   const cam=new T.OrthographicCamera(-2.66,2.66,2.217,-2.217,.01,30);
   cam.position.set(i-2,2.65,10);cam.lookAt(0,1.43,0);
   r.render(scene,cam);
   ctx.drawImage(r.domElement,i*390+24,139,392,327);
   label(name.toUpperCase(),220+i*390,498,34);
   a.dispose();
 }
 for(const [i,title] of ['A    STANDARD','B    DÉBLOCABLE','C    DÉBLOCABLE'].entries())label(title,565+i*556,603,28,i?'#6de8ee':'#ffc559');
 for(const [row,id] of [5,0,10,1,2,11,12,13,14,15].entries()){
   const y=635+row*266;
   ctx.fillStyle=row%2?'#ffffff06':'#ffffff0d';ctx.fillRect(36,y,1928,261);
   label('0'+(row+1),72,y+112,28,'#60fff1','left');label(species[id],72,y+155,34,'#fff','left');
   for(let n=0;n<3;n++){
    const img=new Image();img.src='/src/ui/icons/w'+id+(n?'-'+n:'')+'.webp';await img.decode();
    ctx.drawImage(img,339+556*n,y-6,452,275);
   }
 }
 return sheet.toDataURL('image/jpeg',.965);
 });
 await writeFile('atelier/Modeles-RTX.jpg',Buffer.from(icons.split(',')[1],'base64'));
} finally {await browser.close();await server.close()}

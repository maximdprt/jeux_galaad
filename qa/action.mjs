// Scripted movement demo recorded from the actual game canvas, without HTML HUD.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const b=await chromium.launch({channel:'chrome',args:['--force_high_performance_gpu','--force-high-performance-gpu','--use-angle=d3d11']});
const video=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate','30','-i','pipe:0','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','atelier/Action.mp4'],{stdio:['pipe','ignore','inherit']});
try{
 const p=await b.newPage({viewport:{width:1280,height:720}});
 p.on('pageerror',console.error);
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,200))});
 await p.goto(new URL('../dist/index.html?qa',import.meta.url).href);
 await p.waitForFunction(()=>window.__game);
 await p.evaluate(()=>{
   const g=__game;
   g.renderer.setAnimationLoop(null);
   g.startSolo({mapIndex:0,weapon:5,hero:0,rule:1});g.matchState='playing';
   const v=g.local.body.pos.clone(),put=(a,x,z)=>{a.body.placeAt(v.set(x,.55,z),a.body.up);a.protectT=0};
   put(g.local,0,3.8);g.local.health=1000;
   let t=0;
   g.bots().forEach((a,i)=>{
     put(a,(i%5-2)*1.62,i<5?-.6:-4.6);
     a.model.tagHolder.removeFromParent();
     a.brain.think=()=>{
       const fwd=v.clone().set(0,0,1);
       const look=fwd.clone().setX(.09*Math.sin(t*4+i)).normalize();
       const beat=(t+i*.54)%3.5;
       return {look,fwd,moveX:.5*Math.sin(t*3+i),moveY:.14*Math.sin(t*4),swimHeld:beat<.45,
         fireHeld:beat>2.6,jumpPressed:beat>1.3&&beat<1.334,jumpHeld:beat<1.44,
         dashPressed:i>=5&&beat>2.2&&beat<2.234};
     };
   });
   window.capture=frame=>{
     t=frame/30;
     g.view.fwd.set(.31*Math.sin(t*1.6),0,-1).normalize();
     g.view.pitch=.04+.08*Math.sin(t*3);
     g.qaInput={fireHeld:t>1.2&&t%1.4<.46,moveX:.21*Math.sin(t*2.7)};
     g._frame(g.last+1000/30);
     if(g.errors.length)throw Error(g.errors[0]);
     return g.renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1];
   };
 });
 await p.waitForTimeout(500);
 for(let i=0;i<165;i++){
   const data=await p.evaluate(i=>window.capture(i),i);
   if(!video.stdin.write(Buffer.from(data,'base64')))await once(video.stdin,'drain');
 }
} finally {
 video.stdin.end();
 const [code]=await once(video,'close');
 await b.close();
 if(code)throw Error('ffmpeg '+code);
}

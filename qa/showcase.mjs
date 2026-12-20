import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const dir='atelier/poulpes';
await mkdir(dir,{recursive:true});
try{
 const p=await browser.newPage({viewport:{width:1152,height:648}});
 p.on('pageerror',e=>console.log(e.message));
 await p.goto(server.resolvedUrls.local[0]+'?qa');
 await p.waitForFunction(()=>window.__game);
 await p.evaluate(async()=>{
 const g=__game;
 g.renderer.setAnimationLoop(null);
 const {OctopusModel}=await import('/src/game/octopusModel.js');
 const {CREW}=await import('/src/game/crew.js');
 const {GLOBAL_UNIFORMS}=await import('/src/render/shaderMods.js');
 const {WEAPONS}=await import('/src/game/weapons.js');
 const V=g.camera.position.constructor;
 const W=1152,H=648,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 canvas.width=W;canvas.height=H;
 const ink=[...CREW.map(c=>c[1]),'#ffa334','#47e7ff','#f589fa','#ff9627','#53ffbf'];
 const titles=['Volt','Perle','Atlas','Nimbus','Raja','Trou noir','Résonance','Méduse','Éclipse','Naja'];
 const subs=['Deux esquives à 1,5 s d’intervalle','Dans son encre, Perle récupère 60 PV par seconde.','Sa carapace absorbe 18 % des dégâts.','Un troisième bond en plein vol.','Chaque élimination rend 35 % d’encre.','Le vortex attire les adversaires, puis explose.','L’impulsion rebondit une fois sur le sol.','Un arc touche un deuxième adversaire proche.','Le disque chargé dévie vers sa cible.','Trois projectiles tracent un chemin d’encre.'];
 const arm=[7,8,9,10,7,9,7,8,9,10];
 const X=[-3.5,-1.7,-2.5,-1,-3.6,-6,-5,-5,-5,-5];
 g.startSolo({weapon:7,mapIndex:0});
 g._applySettings({quality:'high'},false);
 const r=g.renderer,cam=g.camera;
 r.setPixelRatio(1);r.setSize(W,H);
 g.matchState='playing';
 const stage=g.scene,up=new V(0,1,0),z=26.9;
 let seenWell,c,foe,other,t,step,n,dt,idx;
 const aim=new V(1,0,0);
 const player=(x,team,color,hero,weapon,kind)=>{
   const a=g._makeCombatant({team,kind,hero,weaponType:weapon,id:String(g.combatants.length),name:''});
   a.model?.dispose();
   a.model=new OctopusModel(color,'',weapon);a.model.setHero(hero);
   stage.add(a.model.root);a.model.revive();
   a.color=color;
   a.body.placeAt(new V(x,.55,z),up);a.renderPos.copy(a.body.pos);a.body.grounded=true;
   a.fwd.set(team===1?1:-1,0,0);a.look.copy(a.fwd);a.alive=true;a.protectT=0;a.updateEye();
   a.brain={think:()=>({moveX:0,moveY:0,fwd:a.fwd,look:a.look})};
   return a;
 };
 function pose(a,h){
   if(!a.alive&&a.model.deathT<0)return;
   const b=a.body;
   a.model.update(h,b.pos,up,a.look,{grounded:b.grounded,speed:b.speed,swimming:a.swimming,charge:a.charge,rolling:false,ground:null});
 }
 function camera(x,y,w,angle=.25){
   cam.fov=27;cam.updateProjectionMatrix();
   const d=w/2/Math.tan(cam.fov*Math.PI/360)/cam.aspect;
   cam.near=Math.max(.08,d-2.65);cam.updateProjectionMatrix();cam.position.set(x,y+Math.sin(angle)*d,z+Math.cos(angle)*d);cam.up.copy(up);cam.lookAt(x,y,z);
   g.env.update(cam,new V(x,.6,z),'high');
   GLOBAL_UNIFORMS.uTime.value=g.time;
   r.render(stage,cam);
 }
 function text(s,x,y,size,color='#fff',weight=600,align='left'){
   ctx.fillStyle=color;ctx.font=weight+' '+size+'px Fredoka, sans-serif';ctx.textAlign=align;ctx.fillText(s,x,y);
 }
 function fade(){
   const gr=ctx.createLinearGradient(0,0,0,H);
   for(const [a,b] of [[0,'#02091de8'],[.31,'#03163500'],[.67,'#020d2000'],[1,'#01091bf9']])gr.addColorStop(a,b);
   ctx.fillStyle=gr;ctx.fillRect(0,0,W,H);
 }
 function bar(x,y,w,f,color){
   ctx.fillStyle='#132843';ctx.beginPath();ctx.roundRect(x,y,w,10,5);ctx.fill();
   if(f>.01){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w*Math.min(1,f),10,5);ctx.fill();}
 }
 window.poster=()=>{
   g._clearCombatants();g.paint.reset();g.paint.update();
   for(let i=0;i<5;i++){
     const a=player((i-2)*1.99,1,ink[i],i,arm[i],'bot');
     a.look.set(.18,.03,1).normalize();
     for(let j=0;j<20;j++)pose(a,1/30);
     a.model.weapons.forEach(w=>w.visible=false);
   }
   camera(0,.64,10.15,.11);
   ctx.drawImage(r.domElement,0,0);fade();
   text('GRAVIPOULPE',44,56,24,'#77f9e4',700);
   text('Les cinq poulpes',44,117,57);
   ctx.fillStyle='#03112dea';ctx.fillRect(0,477,W,171);
   for(let i=0;i<5;i++){
     const x=W*(.5+i)/5;
     text(titles[i],x,535,37,ink[i],700,'center');
     text(CREW[i][2],x,572,23,'#fff',500,'center');
     text(['Dash • 1,5 s','Soins × 2','Dégâts −18 %','Triple saut','Encre +35 %'][i],x,607,19,'#b1c9de',400,'center');
   }
   return canvas.toDataURL('image/png').split(',')[1];
 };
 window.setup=i=>{
  seenWell=false;idx=i;t=0;step=0;g._clearCombatants();g.fx.clear();g.projectiles.clear();g.paint.reset();
  g.paint.setTeamColors(ink[i],'#ff4a73');
  g.arena.setTeamColors(ink[i],'#ff4a73');
  c=g.local=player(X[i],1,ink[i],i%5,arm[i],'local');
  c.look.set(.86,0,.51).normalize();
  c.fwd.copy(aim);c.special=i===5?1:0;c.ink=i===4?.36:1;
  foe=other=null;
  if(i===1){
    c.health=21;c.lastHitT=g.time;
    for(let x=-3;x<=3;x+=.6)g.paint.splat(new V(x,0,z),1.55,1);
  }
  if(i>=2&&i!==3&&i!==6){
    foe=player([0,0,2.5,0,3.55,4,0,.8,4,4][i],2,'#ff496a',0,0,'bot');
    if(i===4)foe.health=22;
    if(i===7||i===5)other=player(i===7?4:6,2,'#ff496a',2,1,'bot');
    if(i===8)foe.body.pos.z-=3;
  }
  for(const a of g.combatants)for(let k=0;k<15;k++)pose(a,.025);
  n=[4,5,4,4,3,5,1,1,1,1][i];
 };
 function simulate(){
  const i=idx,h=1/120;
  const input={moveX:0,moveY:0};
  if(i===0){input.dashPressed=step===66||step===247;}
  if(i===1){input.swimHeld=t>.62&&t<1.92;input.moveY=t>.79&&t<1.75?.28:0;}
  if(i===2 && [90,190].includes(step)){
    foe.look.subVectors(c.renderPos,foe.eye).normalize();g._shoot(foe,0);
  }
  if(i===3){input.jumpPressed=[55,103,151].includes(step);input.jumpHeld=true;}
  if(i===4&&step===98){c.look.subVectors(foe.renderPos,c.eye).normalize();g._shoot(c,7);}
  if(i>=6){
    if(i===8){
      if(step===0){c.charging=true;c.charge=.92;}
      c.look.set(1,0,0);input.fireHeld=step<28;
    }else if(step===20){
      c.look.set(1,i===6?-.24:-.034,0).normalize();g._shoot(c,arm[i]);
    }
  }
  g._simStep(h,input,true);
  g.projectiles.update(h);g.fx.update(h);g.time+=h;t+=h;step++;
 }
 window.render=(frame,skip)=>{
   const i=idx;
   for(let k=0;k<n;k++)simulate();
   dt=n/120;
   for(const a of g.combatants)pose(a,dt);
   if(skip)return null;g.paint.update();
   const heights=[.65,.53,.72,3.5,.65,1.05,.81,.65,1.18,.7];
   camera(i===1?-.22:0,heights[i],[10.7,7.2,8.7,16.9,10.3,17,13,12.7,13,12.8][i],i===8?.77:i===3?.06:.28);
   ctx.drawImage(r.domElement,0,0);fade();
   text(i<5?'ÉQUIPAGE    /    0'+(i+1):i===5?'SUPER-ATTAQUE    /    TOUS LES POULPES':'ARSENAL    /    0'+(i-5),42,47,19,ink[i]);
   text(titles[i],40,109,57);
   text(i<5?CREW[i][2]:i===5?'Touche F':'Ralenti  ×5',W-42,62,27,'#fff',500,'right');
   text(subs[i],40,608,27,'#fff',500);
   let label='',f=0;
   if(i===0){f=1-c.body.dashCd/1.5;label=f>=1?'Dash prêt':c.body.dashCd.toFixed(1)+' s';}
   if(i===1||i===2){f=c.health/100;label=Number(c.health.toFixed(1))+' PV';}
   if(i===3){const j=[55,103,151].filter(v=>v<step).length;f=j/3;label='Sauts   '+j+' / 3';}
   if(i===4){f=c.ink;label='Encre   '+Math.round(c.ink*100)+' %';}
   if(label){text(label,W-42,575,23,ink[i],600,'right');bar(W-274,594,232,f,ink[i]);}
   return canvas.toDataURL('image/jpeg',.94).split(',')[1];
 };
 });
 const write=async(name,base)=>writeFile(name,Buffer.from(base,'base64'));
 await write(dir+'/Equipage.png',await p.evaluate(()=>poster()));
 if(process.argv.includes('--poster'))process.exitCode=0;
 else {
 const preview=process.argv.includes('--preview');
 for(const [name,ids] of [['Poulpes',[0,1,2,3,4]],['Armes',[6,7,8,9]]]){
  const encoder=preview?null:spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','24','-i','-','-an','-vcodec','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/'+name+'.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true});
  for(const i of ids){
    await p.evaluate(i=>setup(i),i);
    const count=i===5?136:i>=6?72:85;
    for(let j=0;j<count;j++){
      const buf=await p.evaluate(([j,i,preview])=>{return render(j,preview&&j!==[19,26,26,45,43,48,37,43,45,42][i]);},[j,i,preview]);
      if(j===[19,26,26,45,43,48,37,43,45,42][i])await write(tmpdir()+'/capture'+i+'.jpg',buf);
      if(encoder&&!encoder.stdin.write(Buffer.from(buf,'base64')))await once(encoder.stdin,'drain');
    }
    console.log(i,await p.evaluate(()=>__game.combatants.map(a=>[a.health|0,a.ink.toFixed(2),a.body.pos.x.toFixed(1)])));
  }
  if(encoder){encoder.stdin.end();if(await once(encoder,'exit').then(a=>a[0]))throw Error('ffmpeg');}
 }
}}finally{await browser.close();await server.close()}

// Deux joueurs en ligne, victime qui court : chaque touche vue par le tireur doit coûter de la vie à la victime.
// La latence ajoutée (40 à 90 ms à chaque envoi) reproduit une vraie liaison.
import {chromium} from 'playwright-core';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {ExpressPeerServer} from 'peer';
import express from 'express';
import assert from 'node:assert/strict';
const app=express(),pair=app.listen(0,'127.0.0.1');await new Promise(r=>pair.once('listening',r));
app.use('/',ExpressPeerServer(pair,{path:'/',allow_discovery:false}));
const html=readFileSync(process.env.P2P_HTML||new URL('../dist/index.html',import.meta.url));
const web=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html'});r.end(html)}).listen(0,'127.0.0.1');await new Promise(r=>web.once('listening',r));
const nav=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
let code=1;
try{
  const url=`http://127.0.0.1:${web.address().port}/?qa&quality=low&net=p2p&peerhost=127.0.0.1:${pair.address().port}`;
  const pages=[];for(let i=0;i<2;i++){const c=await nav.newContext({viewport:{width:320,height:200}}),p=await c.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>console.log('ERR',e.message));
    await p.addInitScript(()=>{const s=RTCDataChannel.prototype.send;RTCDataChannel.prototype.send=function(d){setTimeout(()=>{try{s.call(this,d)}catch{}},40+Math.random()*50)}});
    await p.goto(url);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');pages.push(p);}
  const [a,b]=pages;
  const salon=await a.evaluate(async()=>{await __game._createRoom({name:'Corail',rule:1,mapIndex:0,weapon:5,hero:0});return __game.net.code});
  await b.evaluate(code=>__game._joinRoom({name:'Lagune',code,weapon:5,hero:1}),salon);await a.waitForFunction(()=>__game.net.players.length===2);
  const hote=(await a.evaluate(()=>__game.net.isHost))?a:b;await hote.evaluate(()=>__game.net.startMatch());
  for(const p of pages)await p.waitForFunction(()=>__game.matchState==='playing'&&__game.local?.alive);
  // plus de bots : un duel. La victime traverse à pleine vitesse, le tireur la suit avec le Requin puis l'Espadon.
  const ids=await Promise.all(pages.map(p=>p.evaluate(()=>{const g=__game;g._balanceBots=()=>{};for(const c of [...g.combatants])if(c.isBot)g._removeCombatant(c);g.fx.update=()=>{};g.post.render=()=>{};return g.local.id;})));
  await b.evaluate(()=>{const g=__game,L=g.local,V=L.renderPos.constructor;window.__pris=0;window.__n=0;g._applyDamage=function(c,d){if(c===L){__pris+=d;__n++}};L.alive=true;L.health=100;L.body.placeAt(new V(-4,.55,26),new V(0,1,0));g.view.fwd.set(1,0,0);
    let s=1;g.renderer.setAnimationLoop(null);setInterval(()=>{const x=L.body.pos.x;if(x>5)s=-1;if(x<-5)s=1;L.protectT=0;L.alive=true;g.view.fwd.set(s,0,0);g.qaInput={moveY:1};g._frame(performance.now())},16);});
  for(const [arme,nom] of [[5,'Requin'],[2,'Espadon'],[15,'Orque']]){
    await b.evaluate(()=>{__pris=0;__n=0});
    const vu=await a.evaluate(async([id,arme])=>{const g=__game,L=g.local,V=L.renderPos.constructor;let vus=0,n=0;const f=g.ui.hud.hitmarker;g.ui.hud.hitmarker=()=>{};const o=g.onProjectileHit.bind(g);g.onProjectileHit=(p,c,d,r)=>{if(p.owner===L.id&&c.id===id&&c.alive&&c.protectT<=0){vus+=d;n++}o(p,c,d,r)};
      g.renderer.setAnimationLoop(null);L.weaponType=arme;const fin=performance.now()+(arme===15?11000:9000);
      await new Promise(ok=>{const t=setInterval(()=>{const c=g.combatants.find(x=>x.id===id);L.alive=true;L.pressure=1;L.protectT=0;L.body.placeAt(new V(0,.55,33),new V(0,1,0));if(c){const d=c.renderPos.clone().sub(L.updateEye());const temps=d.length()/(arme===2?150:82);d.addScaledVector(c.body.vel,temps).normalize();g.view.fwd.set(d.x,0,d.z).normalize();g.view.pitch=Math.asin(d.y);}
        const reste=fin-performance.now();g.qaInput={fireHeld:reste>(arme===15?3600:1500)&&(arme===15?Math.floor(performance.now()/420)%6<2:arme!==2||Math.floor(performance.now()/420)%3!==2)};g._frame(performance.now());if(reste<0){clearInterval(t);ok()}},16)});
      g.onProjectileHit=o;g.ui.hud.hitmarker=f;return [vus,n];},[ids[1],arme]);
    const pris=await b.evaluate(()=>[__pris,__n]);console.log(nom,'vu par le tireur',vu,'reçu par la victime',pris);
    assert.ok(vu[1]>=4,nom+' : trop peu de touches pour juger');assert.equal(pris[1],vu[1],nom+' : touches perdues');assert.ok(Math.abs(pris[0]-vu[0])<vu[1]*.1);
  }
  // capacités d'arme : mêmes dégâts des deux côtés, et chaque geste se voit chez l'autre
  await a.evaluate(()=>{const g=__game,L=g.local,V=L.renderPos.constructor;window.__acts=[];const m=g._moveFx;g._moveFx=function(c,i,k,v){if(c!==L)__acts.push(i+k);return m.call(this,c,i,k,v)};window.__vus=0;const o=g.onProjectileHit.bind(g);g.onProjectileHit=(p,c,d,r)=>{if(p.owner===L.id&&c.protectT<=0)__vus+=d;o(p,c,d,r)};
    setInterval(()=>{L.alive=true;L.pressure=1;L.protectT=0;L.body.pos.set(0,.55,33);L.body.vel.set(0,0,0);const c=g.combatants.find(x=>x.isRemote);if(c){const d=c.renderPos.clone().sub(L.updateEye()).normalize();if(L.weaponType===5)d.y+=.1;g.view.fwd.copy(d).setY(0).normalize();g.view.pitch=Math.asin(d.y);}g.qaInput={atoutPressed:!!window.__tape,atoutHeld:!!window.__tape};window.__tape=false;g._frame(performance.now())},16)});
  for(const [arme,nom,veut] of [[5,'grenade',[25,60]],[10,'houle',[30,30]],[14,'jet',[30,30]]]){
    await b.evaluate(()=>{const g=__game,L=g.local,V=L.renderPos.constructor;__pris=0;L.body.placeAt(new V(0,.55,26),new V(0,1,0));clearInterval(window.__cours);for(let i=1;i<9999;i++)clearInterval(i);setInterval(()=>{L.protectT=0;L.alive=true;g.qaInput=window.__q||{};g._frame(performance.now())},16);L.body.placeAt(new V(0,.55,26),new V(0,1,0));});
    await a.waitForTimeout(500);
    await a.evaluate(arme=>{const L=__game.local;L.weaponType=arme;L.resetForSpawn();__vus=0;__tape=true},arme);await a.waitForTimeout(2600);
    const vus=await a.evaluate(()=>__vus),pris=await b.evaluate(()=>__pris);console.log(nom,vus,pris);
    assert.ok(vus===pris&&vus>=veut[0]&&vus<=veut[1],nom+' : '+vus+' vus, '+pris+' pris');
  }
  for(const [arme,geste] of [[0,'roulade0'],[11,'ruee0'],[2,'sonar0'],[13,'bouclier0'],[12,"portail1"],[5,"encre0"]]){
    await b.evaluate(([arme,g2])=>{const g=__game,L=g.local,V=L.renderPos.constructor;L.weaponType=arme;L.resetForSpawn();L.body.placeAt(new V(0,.55,20),new V(0,1,0));g.view.fwd.set(0,0,1);g.view.pitch=-.12;window.__q=g2?{encrePressed:true}:{atoutPressed:true,atoutHeld:true};setTimeout(()=>{__q={}},60)},[arme,geste==='encre0']);
    await a.waitForTimeout(1700);const vu=await a.evaluate(()=>[__acts.splice(0),__game.combatants.find(c=>c.isRemote).shieldT>0,+__game.combatants.find(c=>c.isRemote).renderPos.z.toFixed(1)]);console.log(geste,JSON.stringify(vu));
    assert.ok(vu[0].includes(geste),geste+' invisible chez l’autre');if(arme===13)assert.ok(vu[1],'bulle invisible chez l’autre');if(arme===12)assert.ok(vu[2]>25,'sortie du portail');
    if(geste==='encre0')assert.deepEqual(await a.evaluate(()=>{const g=__game,V=g.camera.position.constructor,n=g.atouts.nuages[0],o=n.pos;return [g.atouts.nuages.length,Math.abs(o.z-20)<.6,g.atouts.voile(new V(0,.9,28),new V(0,.55,12),1)]}),[1,true,true],'nuage au bon endroit chez l’autre');
  }
  console.log('degats OK');code=0;
}catch(e){console.error('ECHEC',e.message.slice(0,500))}finally{await nav.close();web.close();process.exit(code)}

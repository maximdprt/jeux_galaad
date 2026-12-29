// Débit réseau d'une partie à N joueurs, tout le monde bouge et tire ; option : montée limitée (Ko/s) comme sur une petite box.
// node qa/debit.mjs [joueurs] [Ko/s montée] ; P2P_HTML pour comparer deux versions.
import {chromium} from 'playwright-core';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {ExpressPeerServer} from 'peer';
import express from 'express';
const [,,N='3',LIM='0']=process.argv,app=express(),ps=app.listen(0,'127.0.0.1');await new Promise(r=>ps.once('listening',r));app.use('/',ExpressPeerServer(ps,{path:'/',allow_discovery:false}));
const html=readFileSync(process.env.P2P_HTML||new URL('../dist/index.html',import.meta.url)),web=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html'});r.end(html)}).listen(0,'127.0.0.1');await new Promise(r=>web.once('listening',r));
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
let code=1;
try{
  const ps2=[];for(let i=0;i<+N;i++){const p=await(await b.newContext({viewport:{width:320,height:200}})).newPage();p.setDefaultTimeout(120000);p.on('pageerror',e=>console.log('ERR',e.message,(e.stack||'').split('\n').slice(1,5).map(l=>l.trim().split(' ').slice(0,2).join(' ')).join(' < ')));
    await p.addInitScript(lim=>{ // file d'attente à débit fixe devant chaque envoi : `bufferedAmount` la montre au jeu, comme un vrai navigateur
      window.__o=0;window.__m=0;const s=RTCDataChannel.prototype.send;let libre=0;const w=new WeakMap();
      RTCDataChannel.prototype.send=function(d){const n=d.byteLength??d.length;__o+=n;__m++;if(!lim)return s.call(this,d);const t=performance.now(),q=Math.max(t,libre)+n/lim;libre=q;w.set(this,(w.get(this)||0)+n);setTimeout(()=>{w.set(this,w.get(this)-n);try{s.call(this,d)}catch{}},q-t+20+Math.random()*15);};
      if(lim)Object.defineProperty(RTCDataChannel.prototype,'bufferedAmount',{get(){return w.get(this)||0}});
    },+LIM);
    await p.goto(`http://127.0.0.1:${web.address().port}/?qa&quality=low&net=p2p&peerhost=127.0.0.1:${ps.address().port}`);await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');await p.evaluate(()=>{__game.post.render=()=>{}});ps2.push(p);}
  const salon=await ps2[0].evaluate(async()=>{await __game._createRoom({name:'J0',rule:1,mapIndex:0,weapon:15,hero:0});return __game.net.code});
  for(let i=1;i<+N;i++)await ps2[i].evaluate(([c,i,a])=>__game._joinRoom({name:'J'+i,code:c,weapon:a,hero:i%5}),[salon,i,(process.env.ARMES||'5,0,10,15,2').split(',').map(Number)[i%5]]);
  await ps2[0].waitForFunction(n=>__game.net.players.length===n,+N);await ps2[0].evaluate(()=>__game.net.startMatch());
  for(const p of ps2)await p.waitForFunction(()=>__game.matchState==='playing'&&__game.local?.alive);
  for(const p of ps2)await p.evaluate(()=>{const g=__game;g.post.render=()=>{};g.renderer.setAnimationLoop(null);let n=0;setInterval(()=>{n++;g.qaInput={moveY:1,moveX:Math.sin(n/40),fireHeld:n%80<55,lookX:6,jumpPressed:n%70===0,atoutPressed:n%110===0,techPressed:n%170===0,encrePressed:n%430===0};g._frame(performance.now())},25);
    // fluidité des autres : saut de position d'une image à l'autre, rapporté à sa vitesse
    window.__saut=[];window.__age=[];const vu=new Map();setInterval(()=>{for(const c of g.combatants)if(c.isRemote&&c.alive){const a=vu.get(c.id);if(a)__saut.push(c.renderPos.distanceTo(a));vu.set(c.id,c.renderPos.clone());}else vu.delete(c.id);},50);
    setInterval(()=>{for(const r of g.net._recs.values())if(r.valid)__age.push(r.ping??0)},500);});
  await new Promise(r=>setTimeout(r,8000));for(const p of ps2)await p.evaluate(()=>{__o=__m=0;__saut.length=0;__age.length=0});await new Promise(r=>setTimeout(r,15000));
  for(const [i,p] of ps2.entries())console.log(i?'invité':'hôte  ',JSON.stringify(await p.evaluate(()=>{const q=(l,k)=>{l=[...l].sort((a,b)=>a-b);return +(l[l.length*k|0]??0).toFixed(2)};return {'Ko/s':+(__o/15/1000).toFixed(1),messages:Math.round(__m/15),max:__game.net.stats.maxBytes,ping:q(__age,.5),pingMax:q(__age,.98),figes:+(__saut.filter(x=>x<.005).length/__saut.length).toFixed(3),saut99:q(__saut,.99),sautMax:q(__saut,1-1e-9),sautes:[...(__gpP2P.liens||new Map()).values()].reduce((a,l)=>a+l.sautes,0),err:__game.errors.slice(0,2)}})));
  code=0;
}catch(e){console.error('ECHEC',e.message.slice(0,400))}finally{await b.close();process.exit(code)}

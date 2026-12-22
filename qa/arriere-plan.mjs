// P2P avec onglet caché : l'hôte en arrière-plan doit continuer à faire vivre le match, un invité caché doit rester présent.
// Chrome est lancé SANS les options qui désactivent le bridage d'arrière-plan.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {ExpressPeerServer} from 'peer';
import express from 'express';
const app=express(),peerSrv=app.listen(0,'127.0.0.1');
await new Promise(r=>peerSrv.once('listening',r));
app.use('/',ExpressPeerServer(peerSrv,{path:'/',allow_discovery:false}));
const html=readFileSync(new URL('../dist/index.html',import.meta.url));
const web=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html'});r.end(html)}).listen(0,'127.0.0.1');
await new Promise(r=>web.once('listening',r));
const url=`http://127.0.0.1:${web.address().port}/?qa&quality=low&net=p2p&peerhost=127.0.0.1:${peerSrv.address().port}`;
const errors=[];
// sonder par minuteur : une page cachée n'a plus d'images pour vérifier la condition
const wait=(p,f,arg)=>p.waitForFunction(f,arg,{polling:250,timeout:45000});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader'],
  ignoreDefaultArgs:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
try{
  const open=async()=>{
    const p=await(await browser.newContext({viewport:{width:480,height:270}})).newPage();p.setDefaultTimeout(60000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url);await wait(p,()=>window.__game?.ui?.currentScreen==='title');
    return p;
  };
  const a=await open(),b=await open();
  // version différente : un vieux client occupe déjà le salon « vieux »
  await a.evaluate(async()=>{const r=await __game._ensureRoom();window.__old=await r.api.join('gp-vieux');await __old.presence({v:1,n:'Ancien',c:0,t0:5,ph:'lobby'})});
  const refused=await b.evaluate(async()=>{let msg='';const ui=__game.ui,set=ui.setOnline;ui.setOnline=o=>{msg=o.message||msg;return set.call(ui,o)};await __game._joinRoom({name:'Neuf',code:'vieux'});ui.setOnline=set;return [msg,__game.net===null]});
  assert.match(refused[0],/autre version/);assert.equal(refused[1],true);
  await a.evaluate(()=>__old.leave());
  console.log('version différente refusée :',refused[0]);

  const code=await a.evaluate(async()=>{__game.settings.moves=[2,0,0,0,0];await __game._createRoom({name:'Hote',rule:1,mapIndex:1,weapon:5,hero:0});return __game.net.code});
  await b.evaluate(code=>__game._joinRoom({name:'Invite',code,weapon:8,hero:4}),code);
  await wait(a,()=>__game.net.players.length===2);
  console.log('visibilité',await a.evaluate(()=>document.visibilityState),await b.evaluate(()=>document.visibilityState));
  await a.evaluate(()=>__game.net.startMatch());
  for(const p of [a,b])await wait(p,()=>__game.matchState==='playing'&&__game.combatants.length===10);
  assert.equal(await a.evaluate(()=>__game.net.isHost),true);
  await a.evaluate(()=>{const g=__game;g.frames=0;const f=g.post.render;g.post.render=function(...x){g.frames++;return f.apply(this,x)}});
  await b.evaluate(()=>{const g=__game;g.frames=0;const f=g.post.render;g.post.render=function(...x){g.frames++;return f.apply(this,x)}});
  // hélas Chrome sans écran garde souvent « visible » : on reproduit alors ce que fait un onglet caché
  async function hide(p){
    const cdp=await p.context().newCDPSession(p);
    try{const {windowId}=await cdp.send('Browser.getWindowForTarget');await cdp.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'minimized'}});await p.waitForTimeout(600)}catch{/* pas de fenêtre */}
    return p.evaluate(()=>new Promise(done=>{
      let n=0;const count=()=>{n++;requestAnimationFrame(count)};requestAnimationFrame(count);
      const t=setTimeout;t(()=>{
        if(document.hidden&&n<2)return done('onglet réellement caché');
        const raf=window.requestAnimationFrame;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});window.__show=()=>{delete document.hidden;window.requestAnimationFrame=raf;window.setTimeout=t;__game.renderer.setAnimationLoop(null);__game.renderer.setAnimationLoop(x=>__game._frame(x))};
        window.requestAnimationFrame=()=>0;window.setTimeout=(f,ms,...r)=>t(f,Math.max(1000,ms||0),...r);
        done('caché simulé : images coupées, minuteurs de page à 1 s');
      },1200);
    }));
  }
  const sample=p=>p.evaluate(()=>({t:performance.now(),time:__game.time,frames:__game.frames,tl:__game.net.match.tl,players:__game.net.players.length,
    bots:__game.combatants.filter(c=>c.isBot||c.isNetBot).map(c=>c.renderPos.toArray()),kills:__game.combatants.reduce((s,c)=>s+c.kills,0),state:__game.matchState}));
  const moved=(x,y)=>x.bots.filter((q,i)=>Math.hypot(q[0]-y.bots[i][0],q[2]-y.bots[i][2])>1).length;
  for(const [who,p,other] of [['hôte',a,b],['invité',b,a]]){
    console.log(who,':',await hide(p));
    const p0=await sample(p),o0=await sample(other);
    await other.waitForTimeout(8000);
    const p1=await sample(p),o1=await sample(other);
    const rate=(p1.time-p0.time)/((p1.t-p0.t)/1000);
    console.log(`  ${who} caché : ${p1.frames-p0.frames} image, simulation à ${(100*rate).toFixed(0)} % du temps réel ; l'autre voit ${moved(o0,o1)}/${o1.bots.length} bots bouger, ${o1.players} joueurs`);
    assert.ok(p1.frames-p0.frames<=1,'rendu en arrière-plan'); // une image déjà demandée peut encore passer
    assert.ok(rate>.85,'simulation ralentie '+rate);
    assert.ok(moved(o0,o1)>=5,'match figé chez l’autre');
    assert.equal(o1.players,2);assert.equal(p1.players,2);
    if(who==='invité')break;
    await p.evaluate(()=>window.__show?.());
    const cdp=await p.context().newCDPSession(p);
    try{const {windowId}=await cdp.send('Browser.getWindowForTarget');await cdp.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})}catch{/* rien */}
    await p.bringToFront();
    await wait(p,n=>__game.frames>n+2,p1.frames);
  }
  // le mouvement de l'hôte arrive chez l'invité avec sa phase et sa direction
  await b.evaluate(()=>{window.__seen=new Set();const f=__game.netMove;__game.netMove=function(c,m){if(m.id)__seen.add(c.name+' '+m.id+' '+m.phase);return f.call(this,c,m)}});
  await a.evaluate(()=>{const c=__game.local;c.protectT=9;setInterval(()=>{if(c.alive)c.body.mover.buffer=.09},200)});
  await wait(b,()=>[...__seen].some(x=>x==='Hote volt-c 0')&&[...__seen].some(x=>x==='Hote volt-c 1'));
  const net=await a.evaluate(()=>({...__game.net.stats,variant:__game.local.variant}));
  console.log('présence max',net.maxBytes,'octets, rejets',net.rejects,', coupes',net.trims);
  assert.ok(net.maxBytes<=3968&&net.rejects===0);
  for(const p of [a,b])errors.push(...await p.evaluate(()=>__game.errors));
  assert.deepEqual(errors,[]);
  console.log('ARRIÈRE-PLAN OK');
}catch(e){for(const c of browser.contexts())for(const p of c.pages())console.log(await p.evaluate(()=>[document.visibilityState,__game.mode,__game.matchState,__game.net?.isHost,__game.net?.players.length,__game.combatants.length,__game.frames,__gpP2P?.role,...__game.errors]).catch(String));
  console.error('ECHEC',String(e.stack).slice(0,900));errors.push('echec')}finally{
  await browser.close();web.close();peerSrv.close();process.exit(errors.length?1:0);
}

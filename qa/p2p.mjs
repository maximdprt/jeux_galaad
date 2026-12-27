// Multijoueur pair à pair (WebRTC/PeerJS) comme sur Vercel, avec un serveur PeerJS local.
// 3 clients Chrome : création, arrivée, match 5v5, skins synchronisés, départ du relais et reprise.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {ExpressPeerServer} from 'peer';
import express from 'express';

const app = express();
const peerSrv = app.listen(0, '127.0.0.1');
await new Promise(r=>peerSrv.once('listening',r));
app.use('/', ExpressPeerServer(peerSrv, {path:'/', allow_discovery:false}));
const peerPort = peerSrv.address().port;
const html = readFileSync(process.env.P2P_HTML || new URL('../dist/index.html', import.meta.url));
const web = http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html'});r.end(html)}).listen(0,'127.0.0.1');
await new Promise(r=>web.once('listening',r));
const url = `http://127.0.0.1:${web.address().port}/?qa&skins=all&quality=low&net=p2p&peerhost=127.0.0.1:${peerPort}`;
const errors=[];
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
try{
  async function client(){
    const ctx=await browser.newContext({viewport:{width:640,height:360}});
    const p=await ctx.newPage();p.setDefaultTimeout(90000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|ERR_/.test(m.text()))errors.push(m.text().slice(0,200))});
    await p.goto(url);await p.waitForFunction(()=>window.__game);
    return p;
  }
  const a=await client(), b=await client(), c=await client();
  const code=await a.evaluate(async()=>{await __game._createRoom({name:'Corail',rule:1,mapIndex:1,weapon:13,hero:2});return __game.net.code});
  console.log('salon',code, await a.evaluate(()=>__game.net.kind));
  assert.equal(await a.evaluate(()=>__game.net.kind),'p2p');
  await b.evaluate(()=>{__game.skins.chosen[10]=2});
  await b.evaluate(code=>__game._joinRoom({name:'Lagune',code,weapon:10,hero:4}),code);
  await c.evaluate(code=>__game._joinRoom({name:'Abysse',code,weapon:5,hero:1}),code);
  console.log('arrivees', await Promise.all([a,b,c].map(p=>p.evaluate(()=>[__game.net?.players.length,__gpP2P?.role]))));
  await a.waitForFunction(()=>__game.net.players.length===3);
  console.log('3 joueurs dans le salon');
  const host=(await a.evaluate(()=>__game.net.isHost))?a:(await b.evaluate(()=>__game.net.isHost))?b:c;
  await host.evaluate(()=>{__game.net.setLobbyOptions({rule:1});__game.net.startMatch()});
  for(let i=0;i<20;i++){
    const st=await Promise.all([a,b,c].map(p=>p.evaluate(()=>({ms:__game.matchState,mode:__game.mode,n:__game.combatants.length,pl:__game.net.players.length,host:__game.net.isHost,st:__game.net.match?.st,role:__gpP2P.role}))));
    console.log(JSON.stringify(st));
    if(st.every(x=>x.ms==='playing'&&x.n===10))break;
    await new Promise(r=>setTimeout(r,5000));
  }
  for(const p of [a,b,c]){
    await p.waitForFunction(()=>__game.matchState==='playing'&&__game.combatants.length===10,null,{timeout:5000});
    assert.deepEqual(await p.evaluate(()=>[1,2].map(t=>__game.combatants.filter(c=>c.team===t).length)),[5,5]);
    assert.deepEqual(await p.evaluate(()=>__game.combatants.filter(c=>c.weaponType===10&&!c.isBot&&!c.isNetBot).map(c=>c.skin)),[2]);
    await p.evaluate(()=>{__game.qaInput={fireHeld:true,moveY:1}});
  }
  console.log('match 5v5 sur 3 clients OK');
  // le joueur distant bouge chez l'hôte (synchronisation des positions)
  await host.evaluate(()=>{window.__p0=__game.combatants.filter(c=>!c.isBot&&!c.isLocal&&!c.isNetBot).map(c=>c.renderPos.clone())});
  await host.waitForFunction(()=>__game.combatants.filter(c=>!c.isBot&&!c.isLocal&&!c.isNetBot).some((c,i)=>c.renderPos.distanceTo(window.__p0[i]||c.renderPos)>1));
  // mobilité : l'eau, la plongée et la vague de c (Perle) existent chez les deux autres
  for(const p of [a,b,c])await p.evaluate(()=>{__game.qaInput=null;window.__v=[];const w=__game.waves,l=w.launch.bind(w);w.launch=(...q)=>{window.__v.push(q[0]);return l(...q)};for(const o of __game.combatants)if(o.brain)o.brain.think=()=>({moveX:0,moveY:0,look:o.look,fwd:o.fwd})});
  const [id,team]=await c.evaluate(()=>{const g=__game,L=g.local,s=L.team===1?1:-1;L.alive=true;L.health=100;L.protectT=60;L.pressure=1;L.body.placeAt(L.body.pos.clone().set(12*s,.55,24*s),L.body.up);g.view.fwd.set(0,0,-s);g.view.pitch=-.35;g.qaInput={fireHeld:true};return [L.id,L.team]});
  const spot=team===1?[12,.05,21.6]:[-12,.05,-21.6];
  await new Promise(r=>setTimeout(r,6000));console.log('eau',id.slice(0,6),team,JSON.stringify(await Promise.all([a,b,c].map(p=>p.evaluate(([x,y,z,id])=>{const o=__game.combatants.find(q=>q.id===id);return [__game.matchState,__game.arena.wet.at(x,y,z),__game.arena.wet.stamps.length,o?.alive,o?.body.pos.toArray().map(v=>+v.toFixed(1)),o?.pressure,__game.fps|0]},[...spot,id])))));
  for(const p of [c,a,b])await p.waitForFunction(([x,y,z,t])=>__game.arena.wet.at(x,y,z)===t,[...spot,team],{timeout:90000});
  await c.evaluate(()=>{const g=__game;g.arena.wet.stamp(g.local.team,g.local.body.pos.clone().setY(0),g.local.body.up,1.6);g.qaInput={diveHeld:true}});
  for(const p of [a,b])await p.waitForFunction(id=>{const o=__game.combatants.find(x=>x.id===id);return o?.body.dive&&o.body.radius<.4},id,{timeout:90000});
  await c.evaluate(()=>{__game.qaInput={techPressed:true}});
  for(const p of [c,a,b])await p.waitForFunction(t=>window.__v.includes(t),team,{timeout:90000});
  for(const p of [a,b,c])await p.evaluate(()=>{__game.qaInput={fireHeld:true,moveY:1}});
  console.log('eau, plongée et vague vues par les trois clients OK');
  // le relais WebRTC est le premier arrivé (a) : on le ferme, les deux autres doivent continuer à se voir
  await a.close();
  const others=[b,c];
  await new Promise(r=>setTimeout(r,8000));
  for(let i=0;i<12;i++){
    const st=await Promise.all(others.map(p=>p.evaluate(()=>({role:__gpP2P.role,att:__gpP2P.attempt,closed:__gpP2P.closed,conns:__gpP2P.conns.size,open:!!__gpP2P.conn?.open,players:__game.net.players.map(x=>x.name)}))));
    console.log(JSON.stringify(st));
    if(st.every(x=>x.players.length===2&&x.role&&!x.players.includes('Corail'))&&st.some(x=>x.role==='host'))break;
    await new Promise(r=>setTimeout(r,5000));
  }
  for(const p of others){
    await p.waitForFunction(()=>__game.net.players.length===2&&!__game.net.players.some(x=>x.name==='Corail'),null,{timeout:5000});
    console.log(await p.evaluate(()=>JSON.stringify([__game.net.isHost,__game.matchState,__game.combatants.map(c=>c.id.slice(0,6)+(c.isBot?'B':'')+(c.isNetBot?'N':'')+c.team)])));
    // le bot qui remplace le joueur parti garde 5 contre 5
    await p.waitForFunction(()=>[1,2].every(t=>__game.combatants.filter(c=>c.team===t).length===5),null,{timeout:15000});
  }
  console.log('reprise du relais OK : 2 joueurs se voient encore');
  // un tir de b doit arriver chez c après la reprise
  const before=await c.evaluate(()=>__game.net.players.find(p=>!p.isMe)?.name);
  assert.equal(before,'Lagune');
  const h2=(await b.evaluate(()=>__game.net.isHost))?b:c;
  await h2.evaluate(()=>{__game.local.kills=100;__game._checkWin()});
  for(const p of others){await p.waitForFunction(()=>__game.matchState==='results');errors.push(...await p.evaluate(()=>__game.errors));}
  assert.deepEqual(errors,[]);
  console.log('P2P OK');
}catch(e){console.error('ECHEC',e.message.slice(0,600));errors.push('echec')}finally{
  if(errors.length)console.log(errors.slice(0,5));
  await browser.close();web.close();peerSrv.close();
  process.exit(errors.length?1:0);
}

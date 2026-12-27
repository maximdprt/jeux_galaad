import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {once} from 'node:events';

const server = spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'0'},windowsHide:true});
const errors = [];
let browser,dev;
try {
  const [line]=await once(server.stdout,'data');
  const port=String(line).match(/:(\d+)/)[1];
  let url='http://127.0.0.1:'+port+'/?qa&skins=all';
  if(process.argv.includes('--dev')){
    const {createServer}=await import('vite');
    dev=await createServer({configFile:false,plugins:[{name:'lan-test',
      transformIndexHtml:html=>html.replace('<head>', '<head><meta name="gravipoulpe-lan" content="1">')}],
      server:{host:'127.0.0.1',port:0,proxy:{'/gp-':{target:'ws://127.0.0.1:'+port,ws:true}}}});
    await dev.listen();
    url=dev.resolvedUrls.local[0]+'?qa';
    const test=spawn(process.execPath,['qa/courts.mjs',url],{stdio:'inherit',windowsHide:true});
    assert.equal((await once(test,'exit'))[0],0);
  }
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  async function client() {
    const p=await browser.newPage({viewport:{width:850,height:540}});
    p.setDefaultTimeout(+process.env.LAN_TIMEOUT||60000);
    p.on('pageerror', e=>errors.push(e.message));
    p.on('console', m=>{if(m.type()==='error') errors.push(m.text().slice(0,200))});
    await p.goto(url);
    await p.waitForFunction(()=>window.__game);
    await p.evaluate(()=>__game._applySettings({quality:'low'},false));
    return p;
  }
  const a=await client();
  const b=await client();
  await b.evaluate(()=>{__game.skins.chosen[10]=2});
  const code=await a.evaluate(async()=>{await __game._createRoom({name:'Corail',rule:1,mapIndex:1,weapon:13,hero:2});return __game.net.code});
  await b.evaluate(code=>__game._joinRoom({name:'Lagune',code,weapon:10,hero:4}),code);
  await a.waitForFunction(()=>__game.net.players.length===2);
  const host=await a.evaluate(()=>__game.net.isHost)?a:b;
  await host.evaluate(()=>{__game.net.setLobbyOptions({rule:1});__game.net.startMatch()});
  for(const p of [a,b]) {
    await p.waitForFunction(()=>__game.matchState==='playing' && __game.combatants.length===10 && __game.combatants.filter(c=>!c.isBot&&!c.isNetBot).length===2);
    assert.equal(await p.evaluate(()=>__game.pvp.rule),1);
    const teams=await p.evaluate(()=>[1,2].map(t=>__game.combatants.filter(c=>c.team===t).length));
    assert.deepEqual(teams,[5,5]);
    assert.deepEqual(await p.evaluate(()=>__game.combatants.filter(c=>!c.isBot&&!c.isNetBot).map(c=>[c.hero,c.weaponType]).sort()),[[2,8],[4,10]]);
    // skin C de l'Hippocampe de Lagune, vu par les deux clients ; bots : skin = numéro % 3
    assert.deepEqual(await p.evaluate(()=>__game.combatants.filter(c=>c.weaponType===10&&!c.isBot&&!c.isNetBot).map(c=>c.skin)),[2]);
    assert.ok(await p.evaluate(()=>__game.combatants.filter(c=>/^bot-/.test(c.id)).every(c=>c.skin===+c.id.split('-')[1]%3)));
    await p.evaluate(()=>{__game.qaInput={fireHeld:true,moveY:1}});
  }
  await host.evaluate(()=>{
    const g=__game,launch=g._launch;
    g.shotsSeen=new Set();
    g._launch=function(c,...args){this.shotsSeen.add(c.team);return launch.call(this,c,...args)};
  });
  await host.waitForFunction(()=>__game.shotsSeen.size===2);
  const peer=host===a?b:a;
  await peer.evaluate(()=>__game._globalInput({pingPressed:true}));
  await host.waitForFunction(()=>__game.marker?.until>__game.time);
  assert.equal(await host.evaluate(()=>__game.arena.pin.visible&&__game.marker.team!==__game.local.team),false);
  await host.evaluate(()=>{__game.local.kills=100;__game._checkWin()});
  for(const p of [a,b]) {
    await p.waitForFunction(()=>__game.matchState==='results');
    errors.push(...await p.evaluate(()=>__game.errors));
  }
  assert.deepEqual(errors,[]);
  console.log('LAN 5v5 OK');
} finally {
  if(errors.length) console.log(errors.slice(0,3));
  await browser?.close();
  await dev?.close();
  server.kill();
}

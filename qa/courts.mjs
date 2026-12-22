import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1050,height:650}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[2]||new URL('../dist/index.html?qa',import.meta.url).href);
  await page.waitForFunction(()=>window.__game);
  const results=await page.evaluate(()=>{
    const g=window.__game;
    g.renderer.setAnimationLoop(null);
    const step=(input={})=>{
      g._simStep(1/120,{moveX:0,moveY:0,...input},true);
      g.time+=1/120;
      g.projectiles.update(1/120);
    };
    return [0,1,2].map(mapIndex=>{
      g.startSolo({mapIndex,weapon:0,hero:mapIndex});
      g.matchState='playing';
      const c=g.local,b=c.body;
      // Chaque case de navigation est comparée à la collision réelle, avec la même marge de 67 cm.
      const probe=b.pos.clone(),arena=g.arena,still=b.vel.clone().set(0,0,0);
      const contact={normal:b.up.clone()};
      for(let i=0;i<arena.nav.free.length;i++){
        const N=arena.nav,x=i%N.W-N.W/2+.5,z=Math.floor(i/N.W)-N.H/2+.5;
        probe.set(x,.67,z);still.set(0,0,0);contact.grounded=true;
        arena.resolveSphere(probe,still,.67,b.up,contact);
        const free=Math.hypot(probe.x-x,probe.z-z)<1e-6&&probe.y<.67+.39;
        if(arena.nav.free[i]&&!free)throw Error('Navigation '+[x,z,probe.toArray()]);
      }
      const origin=b.pos.clone().set(0,.55,28);
      b.placeAt(origin,b.up);
      step();
      const grounded=b.grounded;
      for(let i=0;i<100;i++)step({jumpHeld:true,jumpPressed:i===0||i===40});
      const high=b.pos.y;
      for(let i=0;i<50;i++)step({swimHeld:true});
      const landed=b.grounded && b.pos.y<.56;
      const floorVersion=g.floor.tex.version;
      const swimming=b.swimming;
      b.placeAt(origin,b.up);
      c.fwd.set(0,0,-1);
      for(let i=0;i<21;i++)step({moveX:1,dashPressed:i===0});
      const dash=b.pos.x;
      step({dashPressed:true,moveX:-1});
      if(b.dashTime>0||Math.abs(b.dashCd-((mapIndex===0?1.5:2.15)-21/120))>.001)throw Error('Dash cooldown');
      const [x,z,r]=g.arena.map.towers[0];
      b.placeAt(origin.clone().set(x,.55,z+r+1.5),b.up);
      for(let i=0;i<24;i++)step({moveY:1,dashPressed:i===0});
      if(Math.abs(b.pos.z-z-r-b.radius)>.01)throw Error('Round cover');
      const hit=g.arena.raycast(origin.clone().set(x,.8,z+r+1),c.fwd,2);
      if(!hit||Math.abs(hit.t-1)>.01)throw Error('Round cover ray');
      b.placeAt(origin,b.up);
      const back=c.fwd.clone().set(0,0,1);
      // mur du fond à H/2 : à 22 m il est hors de portée (19 m), à 16 m il est accroché
      if(b.tryGrapple(g.arena,origin.clone().setX(4).setZ(arena.nav.H/2-22),back))throw Error('Grapple too long');
      b.placeAt(origin,b.up);
      if(!b.tryGrapple(g.arena,origin.clone().setX(4).setZ(arena.nav.H/2-16),back))throw Error('Grapple unavailable');
      b.placeAt(g.arena.pads[0].pos.clone().setY(.55),b.up);
      step();
      const launched=b.vel.y>10;
      g.ui.hud.damageNumber(34);
      for(let i=0;i<780;i++)step();
      g._frame(g.last+25);
      const finite=g.combatants.every(x=>Number.isFinite(x.body.pos.length())&&Math.abs(x.body.pos.x)<arena.nav.W/2&&Math.abs(x.body.pos.z)<arena.nav.H/2);
      // À pied, par les seuls points de passage des bots : chaque dalle haute puis le centre, depuis chaque base.
      let climbs=0;
      const rest=g.combatants.filter(x=>x!==c);
      for(const x of rest){x.alive=false;x.respawnT=1e9;}
      for(const side of [1,-1])for(const [x,z,,,y] of [...arena.map.decks.filter(d=>d[4]>=8),[0,0,0,0,0]]){
        const goal=origin.clone().set(x,y+.55,z);
        c.alive=true;c.health=100;c.protectT=9;
        b.placeAt(origin.clone().set(-12*side,.55,41*side),b.up);
        let done=false;
        for(let i=0;i<4200&&!done;i++){
          if(i%12===0){const way=arena.nav.waypoint(b.pos,goal);c.fwd.set(way.x-b.pos.x,0,way.z-b.pos.z).normalize();}
          step({moveY:.9});
          done=Math.hypot(b.pos.x-x,b.pos.z-z)<3&&Math.abs(b.pos.y-y-.55)<.4;
        }
        if(!done)throw Error('Montée à pied impossible '+[mapIndex,side,x,z,y,b.pos.toArray()]);
        climbs++;
      }
      return {mapIndex,climbs,dash,grounded,high,landed,swimming,launched,finite,floorStable:g.floor.tex.version===floorVersion,errors:g.errors};
    });
  });
  console.log(results);
  for(const r of results){
    assert.ok(r.dash>2.9&&r.dash<3.2);
    assert.ok(r.grounded&&r.high>3.5&&r.landed&&r.swimming&&r.launched&&r.finite);
    assert.ok(r.floorStable);
    assert.deepEqual(r.errors,[]);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }

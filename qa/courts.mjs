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
      // Check the accelerated collision raster against all 7,680 original cells.
      const probe=b.pos.clone(),arena=g.arena;
      for(let i=0;i<arena.nav.free.length;i++){
        const N=arena.nav;probe.set(i%N.W-N.W/2+.5,.55,Math.floor(i/N.W)-N.H/2+.5);
        const free=!arena.boxes.some(box=>box.distanceToPoint(probe)<.67)&&
          !arena.map.towers.some(([x,z,r])=>(x-probe.x)**2+(z-probe.z)**2<(r+.67)**2);
        if(Number(free)!==arena.nav.free[i])throw Error('Navigation '+i);
      }
      const origin=b.pos.clone().set(0,.55,28);
      b.placeAt(origin,b.up);
      step();
      const grounded=b.grounded;
      for(let i=0;i<100;i++)step({jumpHeld:true,jumpPressed:i===0||i===40});
      const high=b.pos.y;
      for(let i=0;i<50;i++)step();
      const landed=b.grounded && b.pos.y<.56;
      const floorVersion=g.floor.tex.version;
      b.placeAt(origin,b.up);
      c.fwd.set(0,0,-1);
      // le mouvement de chaque arène vient de son pilote (Volt, Perle, Atlas) : 3, 4 et 5 m, arrêtés par un pilier
      for(let i=0;i<60;i++)step({moveX:i<56&&c.move.id?1:0,movePressed:i===0});
      const dash=b.pos.x;
      const [x,z,r]=g.arena.map.towers[0];
      b.placeAt(origin.clone().set(x,.55,z+r+1.5),b.up);
      for(let i=0;i<24;i++)step({moveY:1,movePressed:i===0});
      if(Math.abs(b.pos.z-z-r-b.radius)>.01)throw Error('Round cover');
      const hit=g.arena.raycast(origin.clone().set(x,.8,z+r+1),c.fwd,2);
      if(!hit||Math.abs(hit.t-1)>.01)throw Error('Round cover ray');
      b.placeAt(origin,b.up);
      const back=c.fwd.clone().set(0,0,1);
      // mur du fond à H/2 : à 22 m il est hors de portée (19 m), à 16 m il est accroché
      if(b.tryGrapple(g.arena,origin.clone().setZ(arena.nav.H/2-22),back))throw Error('Grapple too long');
      b.placeAt(origin,b.up);
      if(!b.tryGrapple(g.arena,origin.clone().setZ(arena.nav.H/2-16),back))throw Error('Grapple unavailable');
      b.placeAt(g.arena.pads[0].pos.clone().setY(.55),b.up);
      step();
      const launched=b.vel.y>10;
      g.ui.hud.damageNumber(34);
      for(let i=0;i<780;i++)step();
      g._frame(g.last+25);
      const finite=g.combatants.every(x=>Number.isFinite(x.body.pos.length())&&Math.abs(x.body.pos.x)<arena.nav.W/2&&Math.abs(x.body.pos.z)<arena.nav.H/2);
      return {mapIndex,dash,grounded,high,landed,launched,finite,floorStable:g.floor.tex.version===floorVersion,errors:g.errors};
    });
  });
  console.log(results);
  for(const r of results){
    const move=[3,4,5][r.mapIndex];
    assert.ok(r.dash>move-.1&&r.dash<move+.25,'mouvement '+r.dash);
    assert.ok(r.grounded&&r.high>3.5&&r.landed&&r.launched&&r.finite);
    assert.ok(r.floorStable);
    assert.deepEqual(r.errors,[]);
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }

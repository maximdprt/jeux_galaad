// Un match complet de bots par mode, jusqu'à la fin, en simulation accélérée (sans rendu).
import assert from 'node:assert/strict';
import {jeu} from './jeu.mjs';
const want=(process.argv[2]||'0,1,2').split(',').map(Number),diff=+(process.argv[3]??1),seeds=(process.argv[4]||'1').split(',').map(Number);
const {browser,page,errors}=await jeu();
try{
  await page.evaluate(()=>{
    const g=__game;
    window.__party=(rule,mapIndex,diff,seed)=>{
      __QA__.seed(100*seed+rule);
      g.startSolo({rule,mapIndex,weapon:5,hero:rule,difficulty:diff});
      g.matchState='playing';
      const me=g.local,Brain=g.bots()[0].brain.constructor;
      me.botIndex=10;
      const s=window.__stats={t:0,moves:{},shots:{},maxHunters:0,bad:0,stuck:0,longest:0,badges:[],nan:0,starved:0,pulls:0};
      g.ui.hud.streak=n=>s.badges.push(n); // les autres bots ne préviennent pas l'interface
      const auto=new Brain(me,g,diff),fx=g._moveFx,shoot=g._shoot;
      g._moveFx=function(c,id,phase){if(!phase)s.moves[id]=(s.moves[id]||0)+1;return fx.call(this,c,id,phase)};
      g._shoot=function(c,i,k){s.pulls++;const p=c.pressure;shoot.call(this,c,i,k);if(c.pressure===p)s.starved++;else s.shots[i]=(s.shots[i]||0)+1};
      const last=new Map();
      window.__play=(seconds)=>{
        const h=1/120;
        let cmd={};
        for(let n=0;n<seconds*120&&g.matchState==='playing';n++){
          if(me.alive&&n%4===0){cmd=auto.think(h*4);g.view.fwd.copy(cmd.look).setY(0).normalize();me.look.copy(cmd.look);me.fwd.copy(cmd.fwd)}
          else if(!me.alive)auto.reset();
          g._simStep(h,me.alive?{...cmd}:{moveX:0,moveY:0},n%4===0);g.time+=h;s.t+=h;
          g.projectiles.update(h);g.fx.update(h);g._matchClock(h);
          if(n%60)continue;
          for(const c of g.combatants){
            const p=c.body.pos;
            if(!Number.isFinite(p.x+p.y+p.z+c.health+c.pressure))s.nan++;
            if(Math.abs(p.x)>g.arena.nav.W/2||Math.abs(p.z)>g.arena.nav.H/2||p.y<0)s.bad++;
            if(c.isBot&&c.alive&&!(rule===2&&Math.hypot(p.x,p.z)<8)){
              const q=last.get(c.id)||{p:p.clone(),t:s.t};
              if(q.p.distanceTo(p)>1.5||!q.alive){q.p.copy(p);q.t=s.t}
              q.alive=true;last.set(c.id,q);
              if(s.t-q.t>3){s.stuck+=.5;s.longest=Math.max(s.longest,s.t-q.t);}
            }else if(last.has(c.id))last.get(c.id).alive=false;
          }
          for(const foe of g.combatants){
            const others=g.combatants.filter(o=>o.team===foe.team&&o.alive).length;
            if(!foe.alive||others<2)continue;
            const hunters=g.combatants.filter(o=>o.isBot&&o.alive&&o.team!==foe.team&&o.brain.chaseId===foe.id).length;
            // une demi-seconde de tolérance : le temps de se répartir après une élimination
            const run=s.runs??={};run[foe.id]=hunters>2?(run[foe.id]||0)+1:0;
            s.maxHunters=Math.max(s.maxHunters,run[foe.id]>1?hunters:Math.min(hunters,2));
          }
        }
        return {over:g.matchState==='results',t:Math.round(s.t),score:g.pvp.score.map(Math.floor)};
      };
      window.__done=()=>{g._moveFx=fx;g._shoot=shoot;delete g.ui.hud.streak;return {...s,runs:undefined,longest:Math.round(s.longest*10)/10,kills:g.combatants.reduce((a,c)=>a+c.kills,0),deaths:g.combatants.reduce((a,c)=>a+c.deaths,0),
        best:Math.max(...g.combatants.map(c=>c.kills)),errors:g.errors,screen:g.ui.currentScreen}};
    };
  });
  const moves={};
  for(const seed of seeds)for(const rule of want){
    await page.evaluate(([r,d,s])=>__party(r,(r+s-1)%3,d,s),[rule,diff,seed]);
    let r,t0=Date.now();
    do{r=await page.evaluate(()=>__play(20))}while(!r.over&&r.t<900&&Date.now()-t0<150000);
    const s=await page.evaluate(()=>__done());
    console.log(['Survie','Élimination','Capture'][rule],JSON.stringify(r),Math.round((Date.now()-t0)/1000)+' s réelles');console.log(' ',JSON.stringify(s));
    for(const [k,n] of Object.entries(s.moves))moves[k]=(moves[k]||0)+n;
    assert.ok(r.over,'match non terminé');assert.equal(s.screen,'results');
    assert.equal(s.nan,0);assert.equal(s.bad,0);assert.deepEqual(s.errors,[]);
    assert.ok(s.maxHunters<=2,'trop de bots sur la même cible : '+s.maxHunters);
    assert.ok(s.longest<12,'bot bloqué '+s.longest+' s');
    assert.ok(s.kills>0&&Math.abs(s.kills-s.deaths)<=s.deaths*.05,'éliminations comptées une fois');
  }
  console.log('mouvements lancés par les bots',JSON.stringify(moves));
  assert.deepEqual(errors,[]);
  console.log('PARTIES OK');
}finally{if(errors.length)console.log(errors.slice(0,3));await browser.close()}

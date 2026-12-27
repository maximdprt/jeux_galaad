// Parties entières entre bots, sans rendu : rythme, équilibre des équipes, des armes et des pilotes.
// node qa/equilibre.mjs [parties par carte] [difficulté] [règle] ; P2P_HTML pour une autre version.
import {chromium} from 'playwright-core';
const [,,N='4',DIFF='1',RULE='1']=process.argv;
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const lots=await Promise.all([0,1,2].map(async map=>{
  const p=await b.newPage({viewport:{width:320,height:200}});p.setDefaultTimeout(0);p.on('pageerror',e=>console.log('ERR',e.message));
  await p.goto(new URL(process.env.P2P_HTML||'../dist/index.html',import.meta.url).href+'?qa&quality=low');await p.waitForFunction(()=>window.__game?.ui?.currentScreen==='title');
  return p.evaluate(async([N,DIFF,RULE,map])=>{const g=__game,parties=[];g.renderer.setAnimationLoop(null);g.post.render=()=>{};
    for(let n=0;n<N;n++){
      __QA__.seed(100*map+n+1);g.startSolo({mapIndex:map,rule:RULE,weapon:[5,0,10,1,2,11,12,13,14][(n*4+map)%9],hero:(n+map)%5,difficulty:DIFF});g.renderer.setAnimationLoop(null);
      const L=g.local,Brain=g.bots()[0].brain.constructor;L.botIndex=9;const auto=new Brain(L,g,DIFF);L.brainQA=auto;
      g.matchState='playing';const R={map,score:null,duree:0,kills:0,ttk:[],premier:null,armes:{},heros:{},equipes:[0,0],contact:0,pas:0,series:[]};
      const st=(k,o)=>R[k][o]??={k:0,d:0,dg:0,tirs:0,t:0};const debut=new Map();
      const A=g._applyDamage,K=g._kill,S=g._shoot;
      g._applyDamage=function(c,d,who,w,dir){const a=g.combatants.find(x=>x.id===who);if(a&&c.alive&&c.protectT<=0){st('armes',a.weaponType).dg+=Math.min(c.health,this._scaledDamage(c,d));if(g.time-c.lastHitT>2.5)debut.set(c.id,g.time);}return A.call(this,c,d,who,w,dir)};
      g._kill=function(v,who,w){const al=v.alive;const a=g.combatants.find(x=>x.id===who);if(al){R.kills++;R.premier??=R.duree;st('armes',v.weaponType).d++;st('heros',v.hero).d++;if(a&&a!==v){st('armes',a.weaponType).k++;st('heros',a.hero).k++;R.equipes[a.team-1]++;R.ttk.push(g.time-(debut.get(v.id)??g.time));}}return K.call(this,v,who,w)};
      g._shoot=function(c,...k){st('armes',c.weaponType).tirs++;return S.call(this,c,...k)};
      const dt=1/60;let f=0;
      while(g.matchState==='playing'&&R.duree<500){
        if(f++%2===0&&L.alive){const i=auto.think(1/30);L.look.copy(i.look);L.fwd.copy(i.fwd);L._qa=i;}
        const inp=L._qa||auto.input;for(let k=0;k<2;k++){g._simStep(1/120,inp,k===0);g.time+=1/120;for(const c of g.combatants)c.renderPos.copy(c.body.pos);}
        for(const c of g.combatants){g._shock(c,dt);if(c.alive){st('armes',c.weaponType).t+=dt;st('heros',c.hero).t+=dt;R.pas++;if((c.brain||c.brainQA)?.targetId)R.contact++;}}
        g.projectiles.update(dt);g._matchClock(dt);R.duree+=dt;if(f%600===0)await new Promise(r=>setTimeout(r));
      }
      g._applyDamage=A;g._kill=K;g._shoot=S;R.score=g.pvp.score.map(Math.floor);R.vies=[1,2].map(t=>g.combatants.filter(c=>c.team===t).map(c=>c.kills+'/'+c.deaths).join(' '));parties.push(R);
    }
    return parties;},[+N,+DIFF,+RULE,map]);
}));
await b.close();
const P=lots.flat(),som=(f)=>P.reduce((a,x)=>a+f(x),0),med=l=>l.sort((a,b)=>a-b)[l.length>>1]||0;
console.table(P.map(r=>({carte:r.map,duree:r.duree|0,kills:r.kills,'kills/min':+(r.kills/r.duree*60).toFixed(1),equipe1:r.equipes[0],equipe2:r.equipes[1],score:r.score.join('-'),'1er kill':+(r.premier||0).toFixed(1),'ttk méd.':+med(r.ttk).toFixed(2),'en combat %':Math.round(100*r.contact/r.pas),tirs:Object.values(r.armes).reduce((a,x)=>a+x.tirs,0)})));
const NOM={5:'Requin',0:'Dauphins',10:'Hippocampe',1:'Manta',2:'Espadon',11:'Marteau',12:'Huître',13:'Méduse',14:'Nautile'},H=['Volt','Perle','Atlas','Nimbus','Raja'];
for(const [k,noms] of [['armes',NOM],['heros',H]]){const T={};for(const r of P)for(const [o,x] of Object.entries(r[k])){const t=T[noms[o]]??={k:0,d:0,dg:0,tirs:0,t:0};for(const c in x)t[c]+=x[c];}
  console.table(Object.fromEntries(Object.entries(T).map(([n,x])=>[n,{'k/min':+(x.k/x.t*60).toFixed(2),'m/min':+(x.d/x.t*60).toFixed(2),'k/m':+(x.k/x.d).toFixed(2),'dégâts/min':Math.round(x.dg/x.t*60)}])));}
console.log('équipes',som(r=>r.equipes[0]),som(r=>r.equipes[1]),'kills/min',(som(r=>r.kills)/som(r=>r.duree)*60).toFixed(1));

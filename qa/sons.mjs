// Contrôle hors ligne des sons : node qa/sons.mjs   (OfflineAudioContext dans Chrome)
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../src/core/audio.js',import.meta.url)).toString('base64');
const b=await chromium.launch({channel:'chrome',args:['--no-sandbox']});
try{
  const p=await b.newPage();p.setDefaultTimeout(200000);await p.goto('about:blank');
  const r=await p.evaluate(async src=>{
    const {AudioEngine,SFX_NAMES}=await import('data:text/javascript;base64,'+src);
    const SR=32000,db=x=>x>0?20*Math.log10(x):-120;
    const render=async(sec,fn)=>{
      const ctx=new OfflineAudioContext(2,SR*sec,SR),e=new AudioEngine();await e.init({context:ctx});await fn(e);
      const buf=await ctx.startRendering(),L=buf.getChannelData(0),R=buf.getChannelData(1);
      let nan=0,peak=0,last=0,loud=0,win=0,cross=0;const W=SR*.05|0,sq=new Float32Array(L.length);
      for(let i=0;i<L.length;i++){const a=(L[i]+R[i])/2,m=Math.max(Math.abs(L[i]),Math.abs(R[i]));if(!Number.isFinite(m))nan++;peak=Math.max(peak,m);if(m>.003)last=i;
        sq[i]=a*a;win+=sq[i]-(i>=W?sq[i-W]:0);loud=Math.max(loud,win/W);}
      const end=Math.min(last,SR*.3|0);for(let i=1;i<end;i++)if((L[i]>0)!==(L[i-1]>0))cross++;
      return {nan,peak:+peak.toFixed(3),dur:+(last/SR).toFixed(2),niveau:+db(Math.sqrt(loud)).toFixed(1),hz:Math.round(cross/2/(end/SR||1))};
    };
    const out={};
    for(const n of SFX_NAMES)out[n]=await render(4,e=>e.play(n));
    // pire cas : toutes les armes et explosions ensemble, puis une élimination
    out._melee=await render(3,async e=>{for(let k=0;k<4;k++)for(const n of SFX_NAMES.filter(n=>/^tir-|explosion|impact/.test(n)))e.play(n,{delay:k*.09});e.play('kill',{delay:.2});out._voix=e._voices.length;out._killAdmis=e._voices.some(v=>v.prio===5);});
    out._loin=await render(1,e=>e.play('tir-requin',{position:{x:200,y:0,z:0}}));
    out._droite=await (async()=>{const ctx=new OfflineAudioContext(2,SR,SR),e=new AudioEngine();await e.init({context:ctx});e.setListener({x:0,y:0,z:0},{x:0,y:0,z:-1},{x:0,y:1,z:0});e.play('tir-homard',{position:{x:8,y:0,z:0},prio:2});const o=await ctx.startRendering();const s=c=>Math.sqrt(o.getChannelData(c).reduce((a,x)=>a+x*x,0));return +(s(1)/s(0)).toFixed(2);})();
    const e=new AudioEngine();await e.init({context:new OfflineAudioContext(2,SR,SR)});e.play('son-inconnu',{});
    return out;
  },src);
  for(const [n,x] of Object.entries(r))console.log(n.padEnd(18),JSON.stringify(x));
  const s=Object.entries(r).filter(([n])=>!n.startsWith('_'));
  for(const [n,x] of s){assert.equal(x.nan,0,n);assert.ok(x.peak<1&&x.peak>.01,n+' crête '+x.peak);assert.ok(x.dur>.01&&x.dur<3.9,n+' durée '+x.dur);}
  const t=s.filter(([n])=>n.startsWith('tir-')).map(([,x])=>x.niveau),gap=Math.max(...t)-Math.min(...t);
  console.log('écart entre armes',gap.toFixed(1),'dB');
  assert.ok(gap<6);assert.ok(r._melee.peak<1&&r._voix<=24&&r._killAdmis&&r._loin.peak===0&&r._droite>1.15);
}finally{await b.close()}

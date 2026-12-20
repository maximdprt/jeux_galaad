import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PvP,out,RADIUS} from '../src/game/pvp.js';
const equipe=()=>Array.from({length:10},(_,i)=>({team:i<5?1:2,kills:0,deaths:0,alive:true,protectT:0,renderPos:{x:10,y:0,z:0}}));
test('Survie : trois vies, dernier survivant et victoire',()=>{
 const g=new PvP(0),p=equipe();g.update(p,1);assert.deepEqual(g.score,[15,15]);
 for(const c of p.slice(0,5))c.deaths=3;
 p[0].deaths=2;g.update(p,1);assert.equal(g.winner(),null);assert.equal(out(p[0],0),false);
 p[0].deaths++;g.update(p,1);assert.equal(out(p[0],0),true);assert.equal(g.winner(),2);
});
test('Élimination : cumul par équipe, seuil et égalité',()=>{
 const g=new PvP(1),p=equipe();p[0].kills=49;p[1].kills=50;g.update(p,1);assert.equal(g.winner(),null);
 p[1].kills++;g.update(p,1);assert.equal(g.winner(),1);p[9].kills=100;g.update(p,1);assert.equal(g.winner(),0);
});
test('Capture : bord inclus, contestation et plafond de 100 s',()=>{
 const g=new PvP(2),p=equipe();p[0].renderPos.x=RADIUS;g.update(p,99);p[5].renderPos.x=0;g.update(p,10);
 assert.deepEqual(g.score,[99,0]);assert.equal(g.zone,3);assert.equal(g.winner(),null);
 p[5].alive=false;g.update(p,2);assert.equal(g.score[0],100);assert.equal(g.winner(),1);
});
test('Capture : hauteur, protection et absence de double comptage',()=>{
 const g=new PvP(2),p=equipe();p[0].renderPos={x:0,y:5.4,z:0};p[1].protectT=1;p[1].renderPos.x=0;
 p[6].renderPos.x=p[7].renderPos.x=0;g.update(p,3);assert.deepEqual(g.score,[0,3]);
});

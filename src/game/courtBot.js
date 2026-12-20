import {Vector3 as V} from 'three';

// Shared walkable cells. Refresh the next waypoint only a few times per second.
const W=64,H=80;
function waypoint(arena,p,target){
  if(!arena.nav){
    const free=new Uint8Array(W*H),q=new V();
    for(let i=0;i<free.length;i++){
      q.set(i%W-31.5,.55,Math.floor(i/W)-39.5);
      free[i]=!arena.boxes.some(b=>b.distanceToPoint(q)<.67)&&
        !arena.map.towers.some(([x,z,r])=>(x-q.x)**2+(z-q.z)**2<(r+.67)**2);
    }
    arena.nav={free,queue:new Int16Array(W*H),prev:new Int16Array(W*H)};
  }
  const {free,queue,prev}=arena.nav;
  const start=Math.floor(p.x+32)+W*Math.floor(p.z+40);
  prev.fill(-1);prev[start]=start;queue[0]=start;
  let end=1,best=start,min=Infinity;
  for(let i=0;i<end;i++){
    const a=queue[i],d=(a%W-31.5-target.x)**2+(Math.floor(a/W)-39.5-target.z)**2;
    if(d<min){best=a;min=d;if(d<.6)break;}
    for(const n of [a-1,a+1,a-W,a+W])if(free[n]&&prev[n]===-1){
      prev[n]=a;queue[end++]=n;
    }
  }
  let at=best,steps=0;
  while(at!==start){steps++;at=prev[at];}
  while(steps-->3)best=prev[best];
  return new V(best%W-31.5,.55,Math.floor(best/W)-39.5);
}
export class BotBrain {
  constructor(self,game,difficulty){
    this.c=self; this.g=game; this.skill=difficulty;
    this.reset();
  }
  reset(){
    this.targetId=null; this.lockTime=0;
    this.phase=this.c.botIndex*1.73;
    this.goal=null; this.next=0; this.dive=false;this.jumpCd=0;
  }
  think(dt){
    const c=this.c,p=c.renderPos,g=this.g,t=g.time;
    const input={moveX:0,moveY:1};
    let enemy=null,dist=[16,22,29][this.skill];
    for(const o of g.combatants){
      if(o.team===c.team||!o.alive||o.protectT>0)continue;
      const d=p.distanceTo(o.renderPos);
      if(d<dist && g.arena.lineOfSight(c.eye,o.renderPos)){enemy=o;dist=d;}
    }
    const capture=g.pvp.rule===2;
    const center=capture&&Math.hypot(p.x,p.z)<4.8;
    if(!this.goal||t>this.next){
      const a=this.phase+.27*t;
      const goal=new V(3.4*Math.cos(a),.55,3.4*Math.sin(a));
      if(!capture){
        let near=Infinity;
        for(const foe of g.combatants){
          if(!foe.alive||foe.team===c.team)continue;
          const d=p.distanceToSquared(foe.renderPos);
          if(d<near){goal.copy(foe.renderPos);near=d;}
        }
      }
      this.goal=center||p.y>3?goal:waypoint(g.arena,p,goal);
      this.next=t+.27+Math.random()*.09;
    }
    const dir=(this.goal||new V()).clone().sub(p);dir.y=0;dir.normalize();
    const aim=dir.clone().setY(-.26);
    if(this.targetId!==enemy?.id){
      this.targetId=enemy?.id;
      this.lockTime=0;
    }
    this.lockTime+=dt;
    const ready=this.lockTime>[.95,.58,.32][this.skill];
    const burst=(this.lockTime+this.phase)%2.25<[1.05,1.42,1.8][this.skill];
    if(enemy){
      aim.subVectors(enemy.renderPos,c.eye).addScaledVector(enemy.body.vel,Math.min(.4,dist/(c.weaponType===2?170:48))*[.07,.27,.5][this.skill]);
      aim.y+=c.weaponType===2?0:Math.min(3,.004*dist*dist);
      aim.normalize();
      const drift=[.26,.15,.075][this.skill];
      aim.applyAxisAngle(c.body.up,Math.sin(t*3+this.phase)*drift);
      aim.y+=Math.cos(t*2.2+this.phase)*drift*.47;
      if(dist<15 && !capture){
        dir.subVectors(enemy.renderPos,p).setY(0).normalize();
        const side=new V(dir.z,0,-dir.x);
        dir.multiplyScalar(dist<(c.weaponType===1?1.2:6)?-1:1).addScaledVector(side,Math.sin(t*2+this.phase)).normalize();
      }
    }
    if(c.ink<.14)this.dive=true;
    if(c.ink>.78)this.dive=false;
    input.swimHeld=this.dive&&g.paint.teamAt(p)===c.team;
    input.fireHeld=!input.swimHeld && (enemy ? ready && burst : g.paint.teamAt(p.clone().addScaledVector(dir,3))!==c.team);
    if((c.weaponType===2||c.weaponType===9)&&c.charge>.82)input.fireHeld=false;
    this.jumpCd-=dt;
    if(this.jumpCd<0&&c.body.grounded&&g.arena.raycast(p,dir,2)){
      input.jumpPressed=true;this.jumpCd=.8;
    }
    if(!c.body.grounded && p.y>1.6 && !c.body.airUsed && g.arena.raycast(p,dir,2))input.jumpPressed=true;
    input.jumpHeld=true;
    input.dashPressed=!enemy&&!center&&c.body.grounded&&!c.body.dashCd&&Math.random()<dt*.55;
    input.moveY=center?.48:[.76,.86,.96][this.skill];
    input.look=aim.normalize();input.fwd=dir;
    return input;
  }
}

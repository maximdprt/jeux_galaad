import {Vector3 as V} from 'three';

// Cases praticables sur tous les niveaux, calculées une fois par arène (voir world/navigation.js).
import {HALF_X,HALF_Z} from "../world/plans.js";
import {buildNavigation} from "../world/navigation.js";
export function prepareNavigation(arena){
  return arena.nav??=buildNavigation(arena.volumes,2*HALF_X,2*HALF_Z);
}
function waypoint(arena,p,target){return prepareNavigation(arena).waypoint(p,target);}
export class BotBrain {
  constructor(self,game,difficulty){
    this.c=self; this.g=game; this.skill=difficulty;
    this.reset();
  }
  reset(){
    this.highRoute=this.c.botIndex%3===0;this.targetId=null; this.lockTime=0;
    this.phase=this.c.botIndex*1.73;
    this.goal=null; this.next=0; this.dive=false;this.jumpCd=0;
  }
  think(dt){
    const c=this.c,p=c.renderPos,g=this.g,t=g.time;
    const input={moveX:0,moveY:1};
    const marker=g.marker?.team===c.team&&g.marker.until>t&&g.marker.responder===c.id?g.marker:null;
    let enemy=null,dist=[16,22,29][this.skill];
    for(const o of g.combatants){
      if(o.team===c.team||!o.alive||o.protectT>0)continue;
      const d=p.distanceTo(o.renderPos);
      // Nearby sounds and a teammate's ping can draw attention behind us.
      if(d>2.8&&!marker&&o.id!==this.targetId&&
         c.look.dot(o.renderPos.clone().sub(p))<d*-.22)continue;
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
      if(this.highRoute&&p.y>4)this.highRoute=false;
      if(this.highRoute&&Math.abs(p.z)>32&&Math.abs(p.x)>20){
        goal.set(Math.sign(p.x)*34,.55,Math.sign(p.z)*41);
      }
      if(marker&&!enemy)goal.copy(marker.pos);
      this.goal=center&&p.y<3?goal:waypoint(g.arena,p,goal);
      this.next=t+.27+Math.random()*.09+(this.next===0?c.botIndex*.018:0);
    }
    const dir=(this.goal||new V()).clone().sub(p);dir.y=0;dir.normalize();
    const aim=dir.clone().setY(-.26);
    if(this.targetId!==enemy?.id){
      this.targetId=enemy?.id;
      this.lockTime=0;
    }
    this.lockTime+=dt;
    const ready=this.lockTime>[1.2,.58,.32][this.skill];
    const burst=(this.lockTime+this.phase)%2.25<[.9,1.42,1.8][this.skill];
    if(enemy){
      aim.subVectors(enemy.renderPos,c.eye).addScaledVector(enemy.body.vel,Math.min(.4,dist/(c.weaponType===2?170:48))*[.07,.27,.5][this.skill]);
      aim.y+=c.weaponType===2?0:Math.min(3,.004*dist*dist);
      aim.normalize();
      const drift=[.3,.15,.075][this.skill];
      aim.applyAxisAngle(c.body.up,Math.sin(t*3+this.phase)*drift);
      aim.y+=Math.cos(t*2.2+this.phase)*drift*.47;
      if(dist<15 && !capture){
        dir.subVectors(enemy.renderPos,p).setY(0).normalize();
        const side=new V(dir.z,0,-dir.x);
        dir.multiplyScalar(dist<(c.weaponType===1?3.5:6)?-1:1).addScaledVector(side,Math.sin(t*2+this.phase)).normalize();
      }
    }
    if(c.ink<.14)this.dive=true;
    if(c.ink>.78)this.dive=false;
    input.swimHeld=!enemy&&(this.dive||(!center&&Math.sin(t*1.8+this.phase)>.36))&&c.body.grounded;
    input.fireHeld=!!enemy && ready && burst;
    if((c.weaponType===2||c.weaponType===9)&&c.charge>.82)input.fireHeld=false;
    this.jumpCd-=dt;
    const wall=g.arena.raycast(p,dir,2);
    if(this.jumpCd<0&&c.body.grounded&&wall&&wall.normal.y<.5){
      input.jumpPressed=true;this.jumpCd=.8;
    }
    if(!c.body.grounded && p.y>1.6 && !c.body.airUsed && g.arena.raycast(p,dir,2))input.jumpPressed=true;
    input.jumpHeld=true;
    input.dashPressed=!enemy&&!center&&c.body.grounded&&!c.body.dashCd&&Math.random()<dt*.55;
    input.moveY=center?.48:[.76,.86,.96][this.skill];
    if(!enemy&&this.highRoute&&!center&&!c.body.grapple.cooldown&&c.body.grapple.state==='idle'){
      let best=18;
      for(const {pos} of g.arena.anchors){
        const d=c.eye.distanceTo(pos);
        if(d>4&&d<best&&pos.y>p.y+2&&g.arena.lineOfSight(c.eye,pos)){
          aim.subVectors(pos,c.eye).normalize();best=d;
          input.grapplePressed=true;
        }
      }
    }
    input.grappleHeld=input.grapplePressed||c.body.grapple.state==='shoot'||c.body.grapple.state==='attached';
    if(input.grappleHeld){input.swimHeld=false;input.dashPressed=false}
    aim.normalize();
    if(!input.grapplePressed){
      const turn=c.look.angleTo(aim),limit=dt*[3.2,4.6,6.1][this.skill];
      if(turn>limit){
        const axis=new V().crossVectors(c.look,aim);
        if(axis.lengthSq()<1e-8)axis.set(0,1,0);
        aim.copy(c.look).applyAxisAngle(axis.normalize(),limit);
        input.fireHeld=false;
      }
    }
    input.look=aim;input.fwd=dir;
    return input;
  }
}

export const RULES=['Survie','Élimination','Capture','Duel'];
export const GOALS=['Trois vies par joueur. Élimine toute l’équipe adverse.','La première équipe à 100 éliminations gagne.','Tiens le cercle central pendant 100 s cumulées.','Un contre un. Le premier à 10 éliminations gagne.'];
export const DUEL=3;
/** Score qui donne la victoire. */
export const BUT=[0,100,100,10];
export const RADIUS=5.8;
export function out(c,rule){return rule===0&&c.deaths>=3}
export class PvP{
  constructor(rule=0){
    this.rule=RULES[rule]?rule:0;
    this.score=this.rule===0?[15,15]:[0,0];
    this.zone=0;
  }
  update(players,dt){
    const score=this.score,rule=this.rule;
    if(rule===2){
      let zone=0;
      for(const c of players){
        const p=c.renderPos;
        if(c.alive && c.protectT<=0 && p.y<2.8 && p.x*p.x+p.z*p.z<=RADIUS*RADIUS)zone|=c.team;
      }
      this.zone=zone;
      if(zone===1||zone===2){
        const next=score[zone-1]+dt;
        score[zone-1]=next>=100-1e-8?100:next;
      }
    }else{
      score.fill(0);
      for(const c of players)score[c.team-1]+=rule===0?Math.max(0,3-c.deaths):c.kills;
    }
  }
  winner(){
    const [a,b]=this.score;
    const over=this.rule===0?Math.min(a,b)<=0:Math.max(a,b)>=BUT[this.rule];
    return !over?null:a===b?0:a>b?1:2;
  }
}

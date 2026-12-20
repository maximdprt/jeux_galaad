import * as T from 'three';

import { HALF_X as X, HALF_Z as Z } from './courts.js';
const S=7,W=2*X*S,H=2*Z*S;
export class Paint {
  constructor(arena){
    this.arena=arena;
    this.data=new Uint8Array(W*H*4);
    this.owner=new Uint8Array(W*H);
    this.tex=new T.DataTexture(this.data,W,H);
    this.tex.colorSpace=T.SRGBColorSpace;
    this.tex.magFilter=T.LinearFilter;
    this.tex.minFilter=T.LinearMipMapLinearFilter;
    this.tex.generateMipmaps=true;
    this.tex.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(2*X,2*Z),new T.MeshStandardMaterial({map:this.tex,roughness:.48}));
    mesh.rotation.x=-Math.PI/2;
    mesh.receiveShadow=true;
    arena.root.add(mesh);
    this.setTeamColors('#ff6a1f','#3a6bff');
    this.reset();
  }
  setTeamColors(...cs){
    this.colors=cs.map(c=>new T.Color(c).convertLinearToSRGB().toArray().map(x=>Math.round(x*255)));
  }
  reset(){
    this.total=0;this.count=[0,0,0];
    if(this.base){
      this.data.set(this.base);
      this.owner.set(this.empty);
      this.total=this.area;
      this.tex.needsUpdate=true;
      return;
    }
    for(let i=0;i<W*H;i++){
      const x=i%W,y=Math.floor(i/W),u=(x+.5)/S-X,v=Z-(y+.5)/S;
      const post=Math.abs(Math.abs(u)-18);
      const hidden=(Math.abs(post-3)<.325&&Math.abs(v+Math.sign(u)*5)<.65)||
        this.arena.map.towers.some(([a,b,r])=>(a-u)**2+(b-v)**2<r*r)||
        this.arena.map.blocks.some(([a,b,w,d])=>Math.abs(u-a)<w/2&&Math.abs(v-b)<d/2);
      this.owner[i]=hidden?3:0;
      if(!hidden)this.total++;
      const grid=x%28===0||y%28===0;
      const line=Math.abs(v)<.09||Math.abs(Math.hypot(u,v)-6)<.09||Math.abs(Math.abs(u)-22)<.09;
      const tint=((x/28|0)+(y/28|0))%2*9;
      const base=grid?[62,89,112]:line?[213,241,239]:[125+tint,162+tint,179+tint];
      this.data.set(base,i*4);this.data[4*i+3]=255;
    }
    this.base=this.data.slice();
    this.empty=this.owner.slice();
    this.area=this.total;
    this.tex.needsUpdate=true;
  }
  teamAt(p){
    if(p.y>1.05||Math.abs(p.x)>=X||Math.abs(p.z)>=Z)return 0;
    const t=this.owner[Math.floor((Z-p.z)*S)*W+Math.floor((X+p.x)*S)];
    return t===3?0:t;
  }
  splat(p,r,team){
    if(p.y>r+.25||!this.colors[team-1])return 0;
    const a=(p.x+X)*S,b=(Z-p.z)*S,R=r*S;
    let gain=0;
    for(let y=Math.max(0,Math.floor(b-R));y<=Math.min(H-1,b+R);y++)
      for(let x=Math.max(0,Math.floor(a-R));x<=Math.min(W-1,a+R);x++){
        const i=y*W+x,t=this.owner[i];
        if(t===3||t===team)continue;
        const d=((x+.5-a)**2+(y+.5-b)**2)/(R*R);
        if(d>1||d>.50 && d>.74+.24*Math.sin(x*.71+y*.41)*Math.cos(y*.55))continue;
        this.owner[i]=team;
        if(t)this.count[t]--;
        gain++;
        this.data.set(this.colors[team-1],4*i);
      }
    this.count[team]+=gain;
    if(gain)this.dirty=true;
    return gain/(S*S);
  }
  coverage(){return {t1:this.count[1]/this.total,t2:this.count[2]/this.total};}
  update(){if(this.dirty){this.tex.needsUpdate=true;this.dirty=false;}}
}

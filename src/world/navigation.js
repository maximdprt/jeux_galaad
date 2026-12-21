// Navigation sur plusieurs niveaux : un nœud par case d'un mètre et par hauteur praticable.
// Les liens sont obtenus en faisant réellement marcher la sphère du joueur d'une case à l'autre.
import {Vector3 as V} from 'three';
const R=.55,SUB=8,DIRS=[[-1,0],[1,0],[0,-1],[0,1]];

export function buildNavigation(volumes,W,H){
  const halfX=W/2,halfZ=H/2,first=new Int32Array(W*H+1),ys=[],cells=[],free=new Uint8Array(W*H);
  for(let i=0;i<W*H;i++){
    first[i]=ys.length;
    const x=i%W-halfX+.5,z=Math.floor(i/W)-halfZ+.5;
    for(const y of volumes.standings(x,z,.67)){
      if(y===0)free[i]=1;
      ys.push(y);cells.push(i);
    }
  }
  first[W*H]=ys.length;
  const count=ys.length,links=new Int32Array(count*4).fill(-1),walk=new Uint8Array(count*4);
  const p=new V(),v=new V(),contact={grounded:false};
  const nodeUnder=(cell,y)=>{
    let found=-1;
    for(let n=first[cell];n<first[cell+1];n++)if(ys[n]<=y+.2)found=n;
    return found;
  };
  for(let n=0;n<count;n++){
    const cell=cells[n],i=cell%W,j=Math.floor(cell/W);
    for(let k=0;k<4;k++){
      const [dx,dz]=DIRS[k],a=i+dx,b=j+dz;
      if(a<0||b<0||a>=W||b>=H)continue;
      p.set(i-halfX+.5,ys[n]+R,j-halfZ+.5);contact.grounded=true;
      let state=1; // 1 marche, 2 chute, 0 bloqué
      for(let s=1;s<=SUB&&state;s++){
        const x=i-halfX+.5+dx*s/SUB,z=j-halfZ+.5+dz*s/SUB;
        p.x=x;p.z=z;v.set(0,0,0);
        volumes.resolveSphere(p,v,R,contact);
        if(Math.abs(p.x-x)+Math.abs(p.z-z)>1e-6)state=0;
        else if(!contact.grounded)state=2;
      }
      if(!state)continue;
      const target=nodeUnder(b*W+a,p.y-R);
      if(target<0)continue;
      const level=Math.abs(ys[target]-(p.y-R))<.12;
      if(state===1&&!level)continue;
      links[n*4+k]=target;walk[n*4+k]=state===1?1:0;
    }
  }
  const queue=new Int32Array(count),prev=new Int32Array(count),seen=new Uint32Array(count);
  let stamp=0;
  const nav={W,H,free,count,links,walk,ys,cells,
    x:n=>cells[n]%W-halfX+.5,
    z:n=>Math.floor(cells[n]/W)-halfZ+.5,
    // Nœud porteur sous une position (y au centre du corps), en cherchant autour s'il le faut.
    // `level` exige d'abord le bon étage : un point contre un meuble ou un garde-corps ne retombe pas au rez-de-chaussée.
    locate(x,y,z,level=false){
      const ci=Math.max(0,Math.min(W-1,Math.floor(x+halfX))),cj=Math.max(0,Math.min(H-1,Math.floor(z+halfZ)));
      let best=-1,min=Infinity;
      for(let ring=0;ring<=(level?2:3)&&best<0;ring++)for(let j=cj-ring;j<=cj+ring;j++)for(let i=ci-ring;i<=ci+ring;i++){
        if(i<0||j<0||i>=W||j>=H||Math.max(Math.abs(i-ci),Math.abs(j-cj))!==ring)continue;
        const n=nodeUnder(j*W+i,y-R+.35);if(n<0||(level&&ys[n]<y-R-1))continue;
        const d=(nav.x(n)-x)**2+(nav.z(n)-z)**2+4*(ys[n]-y+R)**2;
        if(d<min){min=d;best=n;}
      }
      return best<0&&level?nav.locate(x,y,z):best;
    },
    // Marque tout ce qu'on atteint depuis un point. `onFoot` interdit même de se laisser tomber.
    reach(x,y,z,onFoot=true){
      const start=nav.locate(x,y,z),mark=new Uint8Array(count);
      if(start<0)return mark;
      let end=1;queue[0]=start;mark[start]=1;
      for(let i=0;i<end;i++)for(let k=0;k<4;k++){
        const e=queue[i]*4+k,n=links[e];
        if(n<0||mark[n]||(onFoot&&!walk[e]))continue;
        mark[n]=1;queue[end++]=n;
      }
      return mark;
    },
    waypoint(p,target,out=new V()){
      const start=nav.locate(p.x,p.y,p.z,true),goal=nav.locate(target.x,target.y,target.z,true);
      if(start<0)return out.copy(target);
      stamp++;seen[start]=stamp;prev[start]=start;queue[0]=start;
      let end=1,best=start,min=Infinity;
      for(let i=0;i<end;i++){
        const a=queue[i];
        if(a===goal){best=a;break;}
        const d=(nav.x(a)-target.x)**2+(nav.z(a)-target.z)**2+3*(ys[a]+R-target.y)**2;
        if(d<min){min=d;best=a;}
        for(let k=0;k<4;k++){
          const n=links[a*4+k];
          if(n<0||seen[n]===stamp)continue;
          seen[n]=stamp;prev[n]=a;queue[end++]=n;
        }
      }
      let steps=0;
      for(let at=best;at!==start;at=prev[at])steps++;
      while(steps-->3)best=prev[best];
      return out.set(nav.x(best),ys[best]+R,nav.z(best));
    }
  };
  return nav;
}

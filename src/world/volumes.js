// Volumes de collision d'une arène. Module pur (ni DOM ni rendu) : les essais le chargent sous Node.
//
// Un solide est un prisme à plan rectangulaire, tourné d'un angle `yaw`, dont le dessus et le
// dessous varient linéairement le long de son axe z local. Dalles, murs, rampes et garde-corps
// inclinés partagent ainsi le même calcul. Les volumes ronds sont des cylindres verticaux.

export const STEP=.38;            // marche franchie sans sauter
const SNAP=.3;                    // on reste collé au sol en descendant une rampe
const CELL=8;

export class Volumes {
  constructor(halfX,halfZ){
    this.halfX=halfX;this.halfZ=halfZ;
    this.solids=[];this.rounds=[];
    this.columns=Math.ceil(2*halfX/CELL);this.rows=Math.ceil(2*halfZ/CELL);
    this.cells=Array.from({length:this.columns*this.rows},()=>({solids:[],rounds:[]}));
    this.cast={t:0,nx:0,ny:0,nz:0,solid:null};
  }
  // top/bottom : hauteur constante, ou [côté -z local, côté +z local]
  add({x,z,w,d,top,bottom=-1,yaw=0,role='mur'}){
    const [t0,t1]=Array.isArray(top)?top:[top,top],[b0,b1]=Array.isArray(bottom)?bottom:[bottom,bottom];
    const c=Math.cos(yaw),s=Math.sin(yaw),hw=w/2,hd=d/2;
    const ex=Math.abs(c)*hw+Math.abs(s)*hd,ez=Math.abs(s)*hw+Math.abs(c)*hd;
    const solid={x,z,c,s,hw,hd,t0,t1,b0,b1,yaw,role,minX:x-ex,maxX:x+ex,minZ:z-ez,maxZ:z+ez,maxY:Math.max(t0,t1),minY:Math.min(b0,b1)};
    this.solids.push(solid);this._index('solids',solid);
    return solid;
  }
  addRound(x,z,r,top,bottom=-1){
    const round={x,z,r,top,bottom,minX:x-r,maxX:x+r,minZ:z-r,maxZ:z+r};
    this.rounds.push(round);this._index('rounds',round);
    return round;
  }
  _index(kind,o){
    const margin=1.2;
    const x0=this._column(o.minX-margin),x1=this._column(o.maxX+margin),z0=this._row(o.minZ-margin),z1=this._row(o.maxZ+margin);
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)this.cells[j*this.columns+i][kind].push(o);
  }
  _column(x){return Math.max(0,Math.min(this.columns-1,Math.floor((x+this.halfX)/CELL)));}
  _row(z){return Math.max(0,Math.min(this.rows-1,Math.floor((z+this.halfZ)/CELL)));}
  near(x,z){return this.cells[this._row(z)*this.columns+this._column(x)];}

  // Pousse une sphère hors du décor. `c.grounded` du pas précédent sert à coller aux descentes.
  resolveSphere(p,v,r,c){
    const wasGrounded=c.grounded;
    c.grounded=false;c.planet=null;c.killed=false;c.impact=Math.max(0,-v.y);
    let floor=0;
    const cell=this.near(p.x,p.z);
    for(const o of cell.rounds){
      const dx=p.x-o.x,dz=p.z-o.z,dist=Math.hypot(dx,dz);
      if(dist>=o.r+r||p.y+r<=o.bottom)continue;
      const top=o.top-roundEdge(r,dist-o.r);
      if(p.y-r>=o.top-STEP){if(v.y<=0&&top>floor&&p.y-r<=top+SNAP)floor=top;continue;}
      if(o.bottom>0&&p.y+r<o.bottom+STEP&&v.y>0){p.y=o.bottom-r;v.y=0;continue;}
      const nx=dist?dx/dist:1,nz=dist?dz/dist:0;
      p.x=o.x+nx*(o.r+r);p.z=o.z+nz*(o.r+r);
      const inward=Math.min(0,nx*v.x+nz*v.z);
      v.x-=nx*inward;v.z-=nz*inward;
    }
    for(const o of cell.solids){
      if(p.x<o.minX-r||p.x>o.maxX+r||p.z<o.minZ-r||p.z>o.maxZ+r)continue;
      const dx=p.x-o.x,dz=p.z-o.z,lx=dx*o.c-dz*o.s,lz=dx*o.s+dz*o.c;
      const px=o.hw+r-Math.abs(lx),pz=o.hd+r-Math.abs(lz);
      if(px<=0||pz<=0)continue;
      const k=(Math.max(-o.hd,Math.min(o.hd,lz))+o.hd)/(2*o.hd);
      const top=o.t0+(o.t1-o.t0)*k,bottom=o.b0+(o.b1-o.b0)*k;
      if(p.y+r<=bottom||p.y>=top+r+SNAP)continue;
      if(p.y-r>=top-STEP){
        // Contact d'une sphère sur l'arête : la descente d'un bord est progressive, sans à-coup.
        const edge=top-roundEdge(r,Math.hypot(Math.max(0,r-px),Math.max(0,r-pz)));
        if(v.y<=0&&edge>floor&&p.y-r<=edge+SNAP)floor=edge;
        continue;
      }
      if(bottom>0&&p.y+r<bottom+STEP&&(v.y>0||o.b0!==o.b1)){p.y=bottom-r;if(v.y>0)v.y=0;continue;}
      let nx,nz,push;
      if(px<pz){const side=lx<0?-1:1;nx=o.c*side;nz=-o.s*side;push=px;}
      else{const side=lz<0?-1:1;nx=o.s*side;nz=o.c*side;push=pz;}
      p.x+=nx*push;p.z+=nz*push;
      const inward=Math.min(0,nx*v.x+nz*v.z);
      v.x-=nx*inward;v.z-=nz*inward;
    }
    if(v.y<=0&&p.y<=floor+r+(wasGrounded?SNAP:0)){p.y=floor+r;v.y=0;c.grounded=true;c.normal?.set(0,1,0);}
    return c;
  }

  // Premier impact du segment, sol compris. Remplit this.cast sans rien allouer. Renvoie la distance ou Infinity.
  trace(ox,oy,oz,dx,dy,dz,max){
    const hit=this.cast;
    let best=dy<0?-oy/dy:Infinity;
    if(best<0||best>max)best=Infinity;
    hit.solid=null;hit.nx=0;hit.ny=1;hit.nz=0;
    const ex=ox+dx*max,ez=oz+dz*max;
    const minX=Math.min(ox,ex),maxX=Math.max(ox,ex),minZ=Math.min(oz,ez),maxZ=Math.max(oz,ez);
    const lowest=Math.min(oy,oy+dy*max);
    for(const o of this.solids){
      if(o.maxX<minX||o.minX>maxX||o.maxZ<minZ||o.minZ>maxZ||o.maxY<lowest)continue;
      const rx=ox-o.x,rz=oz-o.z;
      const lx=rx*o.c-rz*o.s,lz=rx*o.s+rz*o.c,ldx=dx*o.c-dz*o.s,ldz=dx*o.s+dz*o.c;
      const st=(o.t1-o.t0)/(2*o.hd),sb=(o.b1-o.b0)/(2*o.hd);
      let near=-Infinity,far=Math.min(best,max),face=-1,miss=false;
      // Six demi-espaces : valeur positive dehors, `rate` sa variation le long du rayon.
      for(let i=0;i<6;i++){
        let out,rate;
        if(i===0){out=lx-o.hw;rate=ldx;}
        else if(i===1){out=-lx-o.hw;rate=-ldx;}
        else if(i===2){out=lz-o.hd;rate=ldz;}
        else if(i===3){out=-lz-o.hd;rate=-ldz;}
        else if(i===4){out=oy-o.t0-st*(lz+o.hd);rate=dy-st*ldz;}
        else{out=o.b0+sb*(lz+o.hd)-oy;rate=sb*ldz-dy;}
        if(Math.abs(rate)<1e-9){if(out>0){miss=true;break;}continue;}
        const t=-out/rate;
        if(rate<0){if(t>near){near=t;face=i;}}else if(t<far)far=t;
        if(near>far){miss=true;break;}
      }
      if(miss||near<0||near>max||near>=best)continue;
      best=near;hit.solid=o;
      if(face===0||face===1){const k=face?-1:1;hit.nx=o.c*k;hit.ny=0;hit.nz=-o.s*k;}
      else if(face===2||face===3){const k=face===3?-1:1;hit.nx=o.s*k;hit.ny=0;hit.nz=o.c*k;}
      else{
        const slope=face===4?st:sb,k=(face===4?1:-1)/Math.hypot(1,slope);
        hit.nx=-slope*o.s*k;hit.ny=k;hit.nz=-slope*o.c*k;
      }
    }
    for(const o of this.rounds){
      if(o.maxX<minX||o.minX>maxX||o.maxZ<minZ||o.minZ>maxZ)continue;
      const rx=ox-o.x,rz=oz-o.z,A=dx*dx+dz*dz,B=rx*dx+rz*dz,C=rx*rx+rz*rz-o.r*o.r,disc=B*B-A*C;
      if(disc>=0&&A>1e-8){
        const t=(-B-Math.sqrt(disc))/A,y=oy+t*dy;
        if(t>=0&&t<best&&t<=max&&y>=o.bottom&&y<=o.top){
          best=t;hit.solid=o;hit.nx=(rx+dx*t)/o.r;hit.ny=0;hit.nz=(rz+dz*t)/o.r;
        }
      }
      for(const top of [true,false]){
        if(top?dy>=0:dy<=0)continue;
        const t=((top?o.top:o.bottom)-oy)/dy;
        if(t>=0&&t<best&&t<=max&&(rx+dx*t)**2+(rz+dz*t)**2<=o.r*o.r){best=t;hit.solid=o;hit.nx=0;hit.ny=top?1:-1;hit.nz=0;}
      }
    }
    hit.t=best;
    return best;
  }
  clear(a,b){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,l=Math.hypot(dx,dy,dz);
    if(l<.05)return true;
    return this.trace(a.x,a.y,a.z,dx/l,dy/l,dz/l,l-.04)===Infinity;
  }
  // Hauteurs où l'on peut tenir debout à la verticale d'un point, du bas vers le haut.
  standings(x,z,r=.6){
    const tops=[0],cell=this.near(x,z);
    for(const o of cell.rounds)if(Math.hypot(x-o.x,z-o.z)<=o.r)tops.push(o.top);
    for(const o of cell.solids){
      const dx=x-o.x,dz=z-o.z,lx=dx*o.c-dz*o.s,lz=dx*o.s+dz*o.c;
      if(Math.abs(lx)<=o.hw&&Math.abs(lz)<=o.hd)tops.push(o.t0+(o.t1-o.t0)*(lz+o.hd)/(2*o.hd));
    }
    return tops.filter((y,i)=>y>=0&&tops.findIndex(o=>Math.abs(o-y)<.05)===i&&!this.blocked(x,y+r,z,r)).sort((a,b)=>a-b);
  }
  blocked(x,y,z,r){
    const cell=this.near(x,z);
    for(const o of cell.rounds)if(Math.hypot(x-o.x,z-o.z)<o.r+r&&y+r>o.bottom&&y-r<o.top-STEP)return true;
    for(const o of cell.solids){
      const dx=x-o.x,dz=z-o.z,lx=dx*o.c-dz*o.s,lz=dx*o.s+dz*o.c;
      if(Math.abs(lx)>=o.hw+r||Math.abs(lz)>=o.hd+r)continue;
      const k=(Math.max(-o.hd,Math.min(o.hd,lz))+o.hd)/(2*o.hd);
      if(y+r>o.b0+(o.b1-o.b0)*k&&y-r<o.t0+(o.t1-o.t0)*k-STEP)return true;
    }
    return false;
  }
}
function roundEdge(r,outside){return outside<=0?0:r-Math.sqrt(Math.max(0,r*r-outside*outside));}

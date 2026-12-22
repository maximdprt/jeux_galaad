// Kit modulaire de resort-aquarium. Chaque pièce écrit sa géométrie dans des lots fusionnés
// (par secteur et par matériau) ET son volume de collision, à partir des mêmes cotes.
import * as T from 'three';
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {mulberry32} from '../util/math.js';

// Nature de la surface, lue par le matériau unique « peinture » (voir materials.js).
export const MAT={UNI:0,BETON:1,CORAIL:2,DALLE:3,METAL:4,LUEUR:5,LAMES:6,LISERE:7,ECAILLE:8,TOLE:9,CRISTAL:10};
export const SLAB=.55, RAIL=.62;
const SECTOR_X=48,SECTOR_Z=39;
const color=new T.Color(),point=new T.Vector3(),normal=new T.Vector3(),turn=new T.Matrix3();

class Batch {
  constructor(){this.position=[];this.normal=[];this.color=[];this.kind=[];this.uv=[];this.index=[];}
  get size(){return this.position.length/3;}
  vertex(p,n,c,kind,u=0,v=0){
    this.position.push(p.x,p.y,p.z);this.normal.push(n.x,n.y,n.z);
    this.color.push(c.r,c.g,c.b);this.kind.push(kind);this.uv.push(u,v);
  }
  geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normal,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.setAttribute('aKind',new T.Float32BufferAttribute(this.kind,1));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.index);
    return g;
  }
}

export class Kit {
  constructor(volumes,palette,seed=1,style='quai'){
    this.volumes=volumes;this.c=palette;this.style=style;this.rng=mulberry32(seed);
    this.batches=new Map();this.cache=new Map();this.walkways=[];
  }
  batch(material,x,z){
    // Le verre et les aquariums ne représentent que quelques triangles : un seul lot chacun.
    const key=material==='peint'?`peint|${x<0?0:1}|${Math.max(-1,Math.min(1,Math.round(z/SECTOR_Z)))}`:material;
    let b=this.batches.get(key);
    if(!b)this.batches.set(key,b=new Batch());
    return b;
  }
  matrix(x,y,z,yaw=0,pitch=0,roll=0){
    return new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
  }
  // Pose une géométrie three. `tint` peut être ignoré si la géométrie porte ses couleurs.
  put(geo,m,tint=0xffffff,kind=MAT.UNI,material='peint'){
    const b=this.batch(material,m.elements[12],m.elements[14]),base=b.size;
    const p=geo.attributes.position,n=geo.attributes.normal,uv=geo.attributes.uv,col=geo.attributes.color,k=geo.attributes.aKind;
    turn.setFromMatrix4(m).invert().transpose();
    if(!col)color.set(tint);
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(m);
      normal.fromBufferAttribute(n,i).applyMatrix3(turn).normalize();
      if(col)color.fromBufferAttribute(col,i);
      b.vertex(point,normal,color,k?k.getX(i):kind,uv?uv.getX(i):0,uv?uv.getY(i):0);
    }
    if(geo.index)for(let i=0;i<geo.index.count;i++)b.index.push(base+geo.index.getX(i));
    else for(let i=0;i<p.count;i++)b.index.push(base+i);
  }
  cached(key,make){let g=this.cache.get(key);if(!g)this.cache.set(key,g=make());return g;}

  // ---------------------------------------------------------------- formes de base
  // Boîte chanfreinée à 44 triangles, normales par face : l'arête lit comme un arrondi.
  box(x,y,z,w,h,d,tint,kind=MAT.UNI,{yaw=0,pitch=0,roll=0,c=.05}={}){
    c=Math.min(c,w*.45,h*.45,d*.45);
    const geo=this.cached(`b${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${c.toFixed(3)}`,()=>chamferBox(w,h,d,c));
    this.put(geo,this.matrix(x,y,z,yaw,pitch,roll),tint,kind);
  }
  plate(x,y,z,w,h,d,tint,kind=MAT.UNI,yaw=0,pitch=0){
    const geo=this.cached(`p${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`,()=>new T.BoxGeometry(w,h,d));
    this.put(geo,this.matrix(x,y,z,yaw,pitch),tint,kind);
  }
  // Empile des anneaux {y, out, tint, kind} le long d'un contour ; la teinte vaut jusqu'à l'anneau suivant.
  loft(contour,rings,m,{top,bottom,topKind=MAT.UNI,bottomKind=MAT.UNI,topBorder}={}){
    const b=this.batch('peint',m.elements[12],m.elements[14]),n=contour.length;
    turn.setFromMatrix4(m);
    const place=(p,ring,nx,ny,nz,kind)=>{
      // Un retrait plus grand que le rayon d'angle tombe sur l'onglet au lieu de se croiser.
      const cut=p.r===undefined?0:Math.min(0,p.r+ring.out),out=ring.out-cut;
      point.set(p.x+p.nx*out+(cut&&p.a*cut),ring.y,p.z+p.nz*out+(cut&&p.b*cut)).applyMatrix4(m);
      normal.set(nx,ny,nz).applyMatrix3(turn).normalize();
      b.vertex(point,normal,color,kind);
    };
    for(let r=0;r<rings.length-1;r++){
      const a=rings[r],e=rings[r+1],dy=e.y-a.y,dout=e.out-a.out;
      if(Math.abs(dy)+Math.abs(dout)<1e-5)continue;
      color.set(a.tint);
      const base=b.size;
      for(const p of contour)for(const ring of [a,e])place(p,ring,p.nx*dy,-dout,p.nz*dy,a.kind??MAT.UNI);
      for(let i=0;i<n;i++){
        const q=base+2*i,s=base+2*((i+1)%n);
        b.index.push(q,s,q+1,s,s+1,q+1);
      }
    }
    const cap=(ring,up,tint,kind)=>{
      color.set(tint);
      const base=b.size;
      for(const p of contour)place(p,ring,0,up,0,kind);
      for(let i=1;i<n-1;i++)up>0?b.index.push(base,base+i,base+i+1):b.index.push(base,base+i+1,base+i);
    };
    let last=rings.at(-1);
    for(const border of [topBorder??[]].flat()){
      color.set(border.tint);
      const inner={y:last.y,out:last.out-border.width},base=b.size;
      for(const p of contour)for(const ring of [last,inner])place(p,ring,0,1,0,border.kind??MAT.UNI);
      for(let i=0;i<n;i++){const q=base+2*i,s=base+2*((i+1)%n);b.index.push(q,s,q+1,s,s+1,q+1);}
      last=inner;
    }
    if(top!==undefined)cap(last,1,top,topKind);
    if(bottom!==undefined)cap(rings[0],-1,bottom,bottomKind);
  }
  // Barre rectangulaire balayée le long d'une ligne brisée ; `side` est l'axe de sa largeur.
  sweep(points,side,w,h,tint,kind=MAT.UNI,taper=null){
    const b=this.batch('peint',points[points.length>>1].x,points[points.length>>1].z),t=new T.Vector3(),out=new T.Vector3();
    color.set(tint);
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]],rings=[];
    points.forEach((p,i)=>{
      t.subVectors(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)]).normalize();
      out.crossVectors(side,t).normalize();
      const k=taper?taper(i/(points.length-1)):1;
      rings.push(corners.map(([a,c])=>({p:p.clone().addScaledVector(side,a*w*k/2).addScaledVector(out,c*h*k/2),side:side.clone().multiplyScalar(a),out:out.clone().multiplyScalar(c)})));
    });
    for(let f=0;f<4;f++){
      const base=b.size,g=(f+1)%4;
      for(const ring of rings){
        const nn=f%2===0?ring[f].out:ring[f].side;
        b.vertex(ring[f].p,nn,color,kind);b.vertex(ring[g].p,nn,color,kind);
      }
      for(let i=0;i<rings.length-1;i++){const q=base+2*i;b.index.push(q,q+2,q+1,q+1,q+2,q+3);}
    }
  }
  tube(points,radius,tint,kind=MAT.UNI,sides=6,segments=8){
    const geo=new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,radius,sides);
    this.put(geo,IDENTITY,tint,kind);geo.dispose();
  }
  glassPane(a,b,height){
    // a, b : pieds du panneau ; le verre est vu des deux côtés (matériau double face).
    const g=this.batch('verre'),base=g.size;
    normal.set(b.z-a.z,0,a.x-b.x).normalize();color.set(this.c.glass);
    const l=a.distanceTo(b);
    for(const [p,y,u] of [[a,0,0],[b,0,l],[b,height,l],[a,height,0]])g.vertex(point.copy(p).setY(p.y+y),normal,color,0,u,y);
    g.index.push(base,base+1,base+2,base,base+2,base+3);
  }
  // Vitre d'aquarium opaque (l'intérieur est peint par le shader) : uv en mètres.
  aquariumPane(x,y,z,w,h,yaw){
    const geo=this.cached(`a${w.toFixed(2)}|${h.toFixed(2)}`,()=>{
      const g=new T.PlaneGeometry(w,h);const uv=g.attributes.uv;
      for(let i=0;i<4;i++)uv.setXY(i,uv.getX(i)*w,uv.getY(i));
      return g;
    });
    this.put(geo,this.matrix(x,y,z,yaw),this.c.water,MAT.UNI,'aquarium');
  }

  // ---------------------------------------------------------------- pièces jouables
  deck(x,z,w,d,y,yaw=0,neighbours=()=>false){
    const c=this.c;
    // Un angle reste vif s'il touche une autre dalle : sinon l'arrondi ouvrirait une encoche.
    const radii=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([a,b])=>{
      const lx=a*(w/2+.25),lz=b*(d/2+.25);
      const near=[[lx,lz],[lx,lz-b],[lx-a,lz]].some(([u,v])=>neighbours(x+u*Math.cos(yaw)+v*Math.sin(yaw),z-u*Math.sin(yaw)+v*Math.cos(yaw)));
      return near?.06:.7;
    });
    this.loft(roundRect(w,d,radii),[
      {y:-SLAB,out:-.24,tint:c.cream,kind:MAT.BETON},{y:-SLAB+.12,out:-.07,tint:c.navy,kind:MAT.LISERE},
      {y:-.17,out:-.07,tint:c.cream},{y:-.15,out:0,tint:c.cream},{y:-.04,out:0,tint:c.cream},{y:0,out:-.05,tint:c.cream}
    ],this.matrix(x,y-.004*(this.walkways.length%4),z,yaw),{top:c.deck,topKind:MAT.DALLE,bottom:c.under,bottomKind:MAT.UNI,topBorder:[{width:.4,tint:c.cream},{width:.16,tint:c.navy,kind:MAT.LISERE}]});
    // Sous-face habitée : caisson bois et réglettes chaudes, comme sous les balcons d'un hôtel.
    const long=d>=w,L=Math.max(w,d)-1.6,S=Math.min(w,d)-1.4,cells=Math.max(1,Math.round(L/4.6));
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const at=(u,v,h)=>[x+(long?u*cos+v*sin:v*cos+u*sin),y+h,z+(long?-u*sin+v*cos:-v*sin+u*cos)];
    for(let i=0;i<cells;i++){
      const v=(i+.5)*L/cells-L/2,len=L/cells-.75;
      const [px,py,pz]=at(0,v,-SLAB-.02);
      this.plate(px,py,pz,long?S*.52:len,.06,long?len:S*.52,c.wood,c.woodKind??MAT.LAMES,yaw);
      for(const s of [-1,1]){
        const [qx,qy,qz]=at(s*S*.37,v,-SLAB-.015);
        this.plate(qx,qy,qz,long?.16:len,.05,long?len:.16,c.warm,MAT.LUEUR,yaw);
      }
    }
    this.volumes.add({x,z,w,d,top:y,bottom:y-SLAB,yaw,role:'dalle'});
    this.walkways.push({x,z,hw:w/2,hd:d/2,c:cos,s:sin,y0:y,y1:y,kind:'deck',yaw});
  }
  ramp(x0,z0,x1,z1,w,y0,y1){
    const c=this.c,L=Math.hypot(x1-x0,z1-z0),yaw=Math.atan2(x1-x0,z1-z0),x=(x0+x1)/2,z=(z0+z1)/2;
    const slope=(y1-y0)/L,pitch=-Math.atan(slope),run=Math.hypot(L,y1-y0),ym=(y0+y1)/2;
    const ground=y0<.01,cut=ground?Math.min(L,(1.72+SLAB)/slope):0;
    const m=this.matrix(x,0,z,yaw);
    // Profil latéral : coin plein tant qu'on ne peut pas passer dessous, puis volée portée.
    const profile=ground?[[0,0],[cut,0],[cut,cut*slope-SLAB],[L,y1-SLAB],[L,y1]]:[[0,y0-SLAB],[L,y1-SLAB],[L,y1],[0,y0]];
    const side=new T.Shape(profile.map(([a,h])=>new T.Vector2(a-L/2,h)));
    const geo=new T.ExtrudeGeometry(side,{depth:w,bevelEnabled:false});
    geo.applyMatrix4(new T.Matrix4().makeBasis(new T.Vector3(0,0,1),new T.Vector3(0,1,0),new T.Vector3(-1,0,0)).setPosition(w/2,0,0));
    this.put(geo,m,c.cream,MAT.BETON);geo.dispose();
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const lay=(lx,lz,lift,W,H,D,tint,kind)=>{
      const h=y0+slope*(lz+L/2)+lift;
      this.plate(x+lx*cos+lz*sin,h,z-lx*sin+lz*cos,W,H,D,tint,kind,yaw,pitch);
    };
    const tread=w-.7,n=Math.round(run/.42);
    lay(0,0,0,tread,.03,run-.1,c.tread,c.treadKind);
    for(let i=0;i<n;i+=c.treadStep)lay(0,-L/2+(i+.5)*L/n,.02,tread-.3,.045,.09,c.treadLine,MAT.UNI);
    for(const s of [-1,1])lay(s*(tread/2+.02),0,.035,.24,.09,run-.06,c.navy,MAT.LISERE);
    // Bandeau marine en retrait sur les flancs de la volée.
    for(const s of [-1,1])lay(s*(w/2+.005),ground?cut*.35:0,-SLAB*.5,.03,.2,(ground?L-cut*.7:L)*run/L*.92,c.navy,MAT.LISERE);
    if(!ground)lay(0,0,-SLAB-.01,w*.3,.05,run*.8,c.warm,MAT.LUEUR);
    if(ground){
      const mid=(-L/2+cut)/2,half=(L/2-cut)/2+cut/2;
      this.volumes.add({x:x+(-L/2+cut/2)*sin,z:z+(-L/2+cut/2)*cos,w,d:cut,yaw,top:[0,cut*slope],bottom:-1,role:'rampe'});
      if(L-cut>.05)this.volumes.add({x:x+(cut/2)*sin,z:z+(cut/2)*cos,w,d:L-cut,yaw,top:[cut*slope,y1],bottom:[cut*slope-SLAB,y1-SLAB],role:'rampe'});
    }else this.volumes.add({x,z,w,d:L,yaw,top:[y0,y1],bottom:[y0-SLAB,y1-SLAB],role:'rampe'});
    this.walkways.push({x,z,hw:w/2,hd:L/2,c:cos,s:sin,y0,y1,kind:'ramp',yaw});
  }
  // Hauteur de marche la plus proche de `y` en ce point, ou null.
  supported(x,z,y,tolerance=.5,except=null){
    for(const o of this.walkways){
      if(o===except)continue;
      const dx=x-o.x,dz=z-o.z,lx=dx*o.c-dz*o.s,lz=dx*o.s+dz*o.c;
      if(Math.abs(lx)>o.hw||Math.abs(lz)>o.hd)continue;
      if(Math.abs(o.y0+(o.y1-o.y0)*(lz+o.hd)/(2*o.hd)-y)<tolerance)return true;
    }
    return false;
  }
  // Garde-corps autour de toutes les dalles et rampes, ouverts aux jonctions et aux sorties de saut.
  rails(){
    for(const o of [...this.walkways]){
      const at=(u,v)=>[o.x+u*o.c+v*o.s,o.z-u*o.s+v*o.c];
      const sides=o.kind==='ramp'?[[1,0],[-1,0]]:[[1,0],[-1,0],[0,1],[0,-1]];
      for(const [a,b] of sides){
        const half=a?o.hd:o.hw,edge=a?o.hw:o.hd,steps=Math.round(half*4),runs=[];
        let from=null;
        for(let i=0;i<=steps;i++){
          const t=(i/steps*2-1)*half,h=a?o.y0+(o.y1-o.y0)*(t+half)/(2*half):o.y0;
          const probe=t<0?Math.min(0,t+.12):Math.max(0,t-.12);
          const [px,pz]=a?at(a*(edge+.3),probe):at(probe,b*(edge+.3)),[qx,qz]=a?at(a*(edge-.1),probe):at(probe,b*(edge-.1));
          const open=this.supported(px,pz,h,.5,o)||this.supported(qx,qz,h,.5,o);
          if(!open&&from===null)from=t;
          if(from!==null&&(open||i===steps)){runs.push([from,open?t-.5/2:t]);from=null;}
        }
        for(let [t0,t1] of runs){
          if(t1-t0<.8)continue;
          const parts=[];
          if(o.kind==='deck'&&t1-t0>9){
            // Sortie de saut signalée par une lisière lumineuse.
            const gaps=Math.max(1,Math.round((t1-t0)/16)),piece=(t1-t0-gaps*2.8)/(gaps+1);
            for(let g=0;g<=gaps;g++)parts.push([t0+g*(piece+2.8),t0+g*(piece+2.8)+piece]);
            for(let g=0;g<gaps;g++){
              const c=t0+(g+1)*piece+g*2.8+1.4,[gx,gz]=a?at(a*(edge-.22),c):at(c,b*(edge-.22));
              this.plate(gx,o.y0+.012,gz,a?.16:2.6,.03,a?2.6:.16,this.c.accent,MAT.LUEUR,o.yaw);
            }
          }else parts.push([t0,t1]);
          for(const [p0,p1] of parts)if(p1-p0>.7){
            const inset=edge-.12,h=t=>a?o.y0+(o.y1-o.y0)*(t+half)/(2*half):o.y0;
            const [ax,az]=a?at(a*inset,p0):at(p0,b*inset),[bx,bz]=a?at(a*inset,p1):at(p1,b*inset);
            this.rail(new T.Vector3(ax,h(p0),az),new T.Vector3(bx,h(p1),bz));
          }
        }
      }
    }
  }
  rail(a,b){
    const c=this.c,flat=Math.hypot(b.x-a.x,b.z-a.z),yaw=Math.atan2(b.x-a.x,b.z-a.z),pitch=-Math.atan2(b.y-a.y,flat),run=a.distanceTo(b);
    const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,mz=(a.z+b.z)/2;
    this.box(mx,my+RAIL-.035,mz,.11,.09,run,c.rail,c.railKind,{yaw,pitch,c:.035});
    if(c.railBars)this.plate(mx,my+RAIL*.5,mz,.055,.055,run,c.rail,c.railKind,yaw,pitch);
    const n=Math.max(1,Math.round(flat/2.1));
    for(let i=0;i<=n;i++){
      const k=n?i/n:0,end=i===0||i===n,p=point.clone().lerpVectors(a,b,k===0?.06/flat:k===1?1-.06/flat:k);
      this.plate(p.x,p.y+RAIL/2-.02,p.z,end?.12:.07,RAIL,end?.12:.08,end&&c.gem?c.cream:c.rail,end&&c.gem?MAT.BETON:c.railKind,yaw);
      if(end&&c.gem&&flat>3)this.gem(p.x,p.y+RAIL+.17,p.z,.13,c.accent);
    }
    this.glassPane(a.clone().setY(a.y+.06),b.clone().setY(b.y+.06),RAIL-.14);
    this.volumes.add({x:mx,z:mz,w:.1,d:flat,yaw,top:[a.y+RAIL,b.y+RAIL],bottom:[a.y,b.y],role:'garde-corps'});
  }
  pillar(x,z,h,r=.55){
    const c=this.c,m=this.matrix(x,0,z),k=Math.min(1.5,h*.36);
    this.loft(circle(r,14),[
      {y:0,out:.2,tint:c.navy,kind:MAT.LISERE},{y:.26,out:.2,tint:c.navy,kind:MAT.LISERE},{y:.34,out:.06,tint:c.cream,kind:MAT.BETON},{y:h*.34,out:0,tint:c.panel,kind:c.panelKind},
      {y:h*.34+.42,out:0,tint:c.cream,kind:MAT.BETON},{y:h-k,out:0,tint:c.cream},{y:h-k*.55,out:.09,tint:c.cream},{y:h-k*.22,out:.32,tint:c.cream},{y:h,out:.78,tint:c.cream}
    ],m,{});
    this.loft(circle(r+.02,14),[{y:h*.34+.5,out:0,tint:c.warm,kind:MAT.LUEUR},{y:h*.34+.56,out:0,tint:c.warm,kind:MAT.LUEUR}],m);
    for(let i=0;i<3;i++){const a=i*2.094+x;this.box(x+Math.sin(a)*(r+.03),h*.62,z+Math.cos(a)*(r+.03),.2,.62,.1,c.warm,MAT.LUEUR,{yaw:a,c:.05});}
    this.volumes.addRound(x,z,r+.05,h);
  }
  gem(x,y,z,r,tint,stretch=1.5){
    const geo=this.cached('losange',()=>new T.OctahedronGeometry(1));
    this.put(geo,this.matrix(x,y,z,.4).scale(new T.Vector3(r,r*stretch,r)),tint,MAT.CRISTAL);
  }
  crystal(x,y,z,h,tint,lean=.3){
    const geo=this.cached('cristal',()=>{
      const g=mergePlain([new T.CylinderGeometry(.16,.12,.7,6).translate(0,.35,0),new T.ConeGeometry(.16,.3,6).translate(0,.85,0)]);g.computeVertexNormals();return g;});
    this.put(geo,this.matrix(x,y,z,this.rng()*6,(this.rng()-.5)*lean*2,(this.rng()-.5)*lean*2).scale(new T.Vector3(h,h,h)),tint,MAT.CRISTAL);
  }
  // Couvert sculpté : muret à crête en vague (quai), bloc à redan (docks), bloc biseauté (prisme).
  // Trois tiers, trois hauteurs, mêmes volumes que la collision.
  coral(x,z,w,d,h,tone,variant,y=0){
    const c=this.c,long=d>w,L=(long?d:w)-.3,D=(long?w:d)-.35,yaw=long?Math.PI/2:0,cos=Math.cos(yaw),sin=Math.sin(yaw),foot=.32;
    // Mêmes cotes que la collision d'origine : socle plein de 32 cm, puis trois tiers.
    const heights=[[1,.62,.86],[.7,1,.6],[.86,.6,1]][variant%3].map(k=>foot+k*(h-foot));
    const at=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
    const key=`mur${L.toFixed(2)}|${D.toFixed(2)}|${h}|${variant%3}|${this.style}`;
    const body=this.cached(key,()=>coverGeometry(L-.08,D-.1,heights,this.style)),cap=this.cached(key+'c',()=>coverGeometry(L,D,heights,this.style,true));
    const m=this.matrix(x,y,z,yaw);
    this.put(body,m,c.cream,MAT.BETON);this.put(cap,m,this.style==='quai'?c.navy:c.cream,this.style==='quai'?MAT.LISERE:MAT.BETON);
    this.box(x,y+foot/2,z,L+.3,foot,D+.35,c.cream,MAT.BETON,{yaw,c:.07});this.box(x,y+foot-.05,z,L+.32,.09,D+.37,c.navy,MAT.LISERE,{yaw,c:.03});
    this.volumes.add({x,z,w,d,top:y+foot,bottom:y||-1,role:'bac'});
    for(let i=0;i<3;i++){
      const u=(i-1)*L/3,[px,pz]=at(u,0);
      this.volumes.add({x:px,z:pz,w:L/3,d:D,yaw,top:y+heights[i],bottom:y||-1,role:'corail'});
    }
    const low=Math.min(...heights);
    for(const s of [-1,1]){
      const face=s*(D/2-.035),turnY=yaw+(s<0?Math.PI:0);
      if(this.style==='quai'){
        // Niche en éventail et coquille en relief.
        const [px,pz]=at(0,face),r=Math.min(L*.3,(low-foot)*.82);
        this.put(this.cached('niche'+r.toFixed(2),()=>new T.CircleGeometry(r,18,0,Math.PI)),this.matrix(px,y+foot,pz,turnY),c.panel,MAT.ECAILLE);
        this.put(this.cached('arc'+r.toFixed(2),()=>new T.TorusGeometry(r,.045,5,18,Math.PI)),this.matrix(px,y+foot,pz,turnY),c.navy,MAT.LISERE);
        this.put(this.cached('coquille',()=>shellGeometry()),this.matrix(px,y+foot+.01,pz,turnY).scale(new T.Vector3(r*.62,r*.72,r*.4)),c.cream,MAT.BETON);
      }else{
        const [px,pz]=at(-L*.08,face);
        this.box(px,y+foot+(low-foot)*.42,pz,L*.62,(low-foot)*.55,.07,c.panel,c.panelKind,{yaw,c:.03});
        const [qx,qz]=at(L*.2,face+s*.02);
        this.box(qx,y+foot+(low-foot)*(this.style==='prisme'?.8:.16),qz,L*.24,.1,.07,this.style==='prisme'?c.accent:c.warm,MAT.LUEUR,{yaw,c:.02});
      }
      // Vie marine au pied, sans collision (moins de 45 cm).
      const u=(tone?1:-1)*s*L*.36;
      for(let i=0;i<3;i++){
        const [px,pz]=at(u+(i-1)*.32,s*(D/2+.28+.08*(i%2)));
        if(i%2===0)this.pebble(px,y,pz,.2+.08*this.rng());
        else this.reefling(px,y+.1,pz,.42);
      }
    }
  }
  // Petit bouquet vivant, propre au style de l'arène.
  reefling(x,y,z,s){
    const c=this.c;
    if(this.style==='prisme'&&this.rng()>.45)for(let i=0;i<3;i++)this.crystal(x+(i-1)*s*.22,y-.05,z+(i%2)*s*.15,s*(.8+.5*this.rng()),i%2?c.accent:c.coral[0]);
    else this.sprig(x,y-.04,z,s,c.reef[Math.floor(this.rng()*c.reef.length)]);
  }
  pebble(x,y,z,s){
    const geo=this.cached('galet',()=>{const g=new T.IcosahedronGeometry(1,1),p=g.attributes.position;for(let i=0;i<p.count;i++){const k=1+.12*Math.sin(p.getX(i)*4+p.getY(i)*3);p.setXYZ(i,p.getX(i)*k,p.getY(i)*.66*k,p.getZ(i)*k);}g.computeVertexNormals();return g;});
    this.put(geo,this.matrix(x,y+s*.25,z,this.rng()*6).scale(new T.Vector3(s,s,s)),c_rock(this.c,this.rng()));
  }
  trough(x,z,w,d,h,yaw=0,y=0){
    const c=this.c,long=yaw!==0;
    this.loft(roundRect(long?d:w,long?w:d,[.45,.45,.45,.45]),[
      {y:0,out:-.05,tint:c.navy,kind:MAT.LISERE},{y:.09,out:-.05,tint:c.cream},{y:.1,out:0,tint:c.cream,kind:MAT.BETON},{y:h-.05,out:0,tint:c.cream},{y:h,out:-.05,tint:c.cream}
    ],this.matrix(x,y,z,yaw),{top:c.soil,topBorder:{width:.13,tint:c.cream}});
    this.volumes.add({x,z,w,d,top:y+h,bottom:y||-1,role:'bac'});
  }
  // Jardinière haute, couvert plein.
  planter(x,z,w,d,h,y=0){
    const c=this.c;
    this.loft(roundRect(w,d,[.5,.5,.5,.5]),[
      {y:0,out:-.1,tint:c.navy,kind:MAT.LISERE},{y:.16,out:-.1,tint:c.cream},{y:.2,out:-.03,tint:c.cream,kind:MAT.BETON},{y:h*.55,out:0,tint:c.navy,kind:MAT.LISERE},
      {y:h*.55+.16,out:0,tint:c.cream,kind:MAT.BETON},{y:h-.08,out:0,tint:c.cream},{y:h,out:-.08,tint:c.cream}
    ],this.matrix(x,y,z),{top:c.soil,topBorder:{width:.2,tint:c.cream}});
    this.volumes.add({x,z,w,d,top:y+h,bottom:y?y:-1,role:'bac'});
    const n=Math.max(4,Math.round(w*d/1.5));
    for(let i=0;i<n;i++){
      const u=(this.rng()-.5)*(w-.8),v=(this.rng()-.5)*(d-.8);
      if(i%4===0)this.bush(x+u,y+h,z+v,.55+.3*this.rng());
      else if(i%4===2)this.pebble(x+u,y+h-.05,z+v,.28+.2*this.rng());
      else this.reefling(x+u,y+h,z+v,.6+.45*this.rng());
    }
  }
  bush(x,y,z,s){
    const geo=this.cached('buisson',()=>leafRosette(6,.6,.17,1.1));
    this.put(geo,this.matrix(x,y,z,this.rng()*6).scale(new T.Vector3(s,s,s)),[this.c.leaf,this.c.leafLight][this.rng()>.5?1:0]);
  }
  sprig(x,y,z,s,tint){
    const geo=this.cached('rameau',()=>sprigGeometry());
    this.put(geo,this.matrix(x,y,z,this.rng()*6).scale(new T.Vector3(s,s,s)),tint);
  }
  // Lampadaire : coquille (quai), lanterne de quai (docks), méduse (prisme).
  lamp(x,z,h,y=0){
    const c=this.c,m=this.matrix(x,y,z),top=h-1.1;
    this.loft(circle(.12,10),[{y:0,out:.42,tint:c.navy,kind:MAT.LISERE},{y:.2,out:.42,tint:c.cream,kind:MAT.BETON},{y:.6,out:.2,tint:c.navy,kind:MAT.LISERE},{y:.72,out:.08,tint:c.cream,kind:MAT.BETON},
      {y:top-.3,out:0,tint:c.navy,kind:MAT.LISERE},{y:top-.12,out:.12,tint:c.navy,kind:MAT.LISERE},{y:top,out:.02,tint:c.navy,kind:MAT.LISERE}],m,{top:c.navy});
    if(this.style==='quai'){
      for(let i=0;i<7;i++){
        const a=i/7*6.2832,geo=this.cached('petale',()=>{const g=new T.SphereGeometry(.34,8,6);g.scale(.62,1.25,.3);return g;});
        this.put(geo,this.matrix(x+Math.sin(a)*.3,y+top+.42,z+Math.cos(a)*.3,a,.42),c.warm,MAT.LUEUR);
        this.sweep([0,.35,.7,1].map(k=>new T.Vector3(x+Math.sin(a+.45)*(.12+.42*k),y+top+.95*k,z+Math.cos(a+.45)*(.12+.42*k))),new T.Vector3(Math.cos(a+.45),0,-Math.sin(a+.45)),.06,.06,c.navy,MAT.LISERE);
      }
      this.gem(x,y+top+.9,z,.16,c.accent);
    }else{
      const s=this.style==='docks'?.34:.42;
      this.put(this.cached('globe',()=>new T.SphereGeometry(1,12,8)),this.matrix(x,y+top+.4,z).scale(new T.Vector3(s,s*1.1,s)),this.style==='docks'?c.warm:c.coral[0],MAT.LUEUR);
      for(const k of [0,1,2])this.put(this.cached('cerceau',()=>new T.TorusGeometry(1,.09,5,16)),this.matrix(x,y+top+.4,z,k*1.047).scale(new T.Vector3(s*1.12,s*1.2,s*1.12)),c.navy,MAT.LISERE);
    }
  }
  container(x,z,w,d,h,tint,y0=0){
    const c=this.c,long=d>w,L=long?d:w,D=long?w:d,yaw=long?Math.PI/2:0,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const at=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
    this.box(x,y0+h/2+.05,z,L-.1,h-.1,D-.1,tint,MAT.UNI,{yaw,c:.16});
    const n=Math.round(L/.62);
    for(const s of [-1,1]){
      for(let i=0;i<n;i++){const [px,pz]=at((i+.5)*(L-1)/n-(L-1)/2,s*(D/2-.045));this.plate(px,y0+h*.5,pz,.3,h-.62,.09,tint,MAT.UNI,yaw);}
      for(const t of [-1,1]){const [px,pz]=at(t*(L/2-.14),s*(D/2-.14));this.box(px,y0+h/2,pz,.28,h,.28,c.navy,MAT.LISERE,{yaw,c:.05});}
      for(const y of [.12,h-.1]){const [px,pz]=at(0,s*(D/2-.1));this.box(px,y0+y,pz,L-.3,.2,.2,c.cream,MAT.UNI,{yaw,c:.05});}
      const [ex,ez]=at(s*(L/2-.03),0);
      this.box(ex,y0+h*.5,ez,.06,h*.66,D-.8,c.cream,MAT.UNI,{yaw,c:.02});
      this.plate(ex,y0+h*.62,ez,.075,.16,D-1.2,c.warm,MAT.LUEUR,yaw);
    }
    if(tint===c.net)for(const s of [-1,1]){
      for(let i=1;i<7;i++){const [px,pz]=at((i/7-.5)*(L-.5),s*(D/2+.01));this.plate(px,y0+h*.5,pz,.06,h-.3,.04,c.rail,MAT.UNI,yaw);}
      for(let i=1;i<4;i++){const [px,pz]=at(0,s*(D/2+.012));this.plate(px,y0+h*i/4,pz,L-.4,.06,.04,c.rail,MAT.UNI,yaw);}
    }
    this.volumes.add({x,z,w,d,top:y0+h,bottom:y0||-1,role:'conteneur'});
  }
  // Cloison ou bloc vitré : cadre crème, fausse profondeur d'aquarium sur les deux grandes faces.
  tank(x,z,w,d,h){
    const c=this.c,long=d>w,L=long?d:w,D=long?w:d,yaw=long?Math.PI/2:0,cos=Math.cos(yaw),sin=Math.sin(yaw);
    const at=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos],foot=.5,head=.42;
    this.box(x,foot/2,z,L,foot,D,c.cream,MAT.BETON,{yaw,c:.08});
    this.box(x,h-head/2,z,L,head,D,c.cream,MAT.BETON,{yaw,c:.08});
    this.box(x,foot+.03,z,L-.02,.1,D+.03,c.navy,MAT.LISERE,{yaw,c:.02});
    this.box(x,h-head-.02,z,L-.02,.08,D+.03,c.warm,MAT.LUEUR,{yaw,c:.02});
    this.box(x,h/2,z,L-.3,h-.4,D-.3,c.navyDark,MAT.UNI,{yaw,c:.02});
    for(const s of [-1,1]){
      const [px,pz]=at(s*(L/2-.17),0);
      this.box(px,h/2,pz,.34,h-.2,D,c.cream,MAT.BETON,{yaw,c:.08});
      const [ax,az]=at(0,s*(D/2-.08));
      this.aquariumPane(ax,(foot+h-head)/2,az,L-.6,h-foot-head,yaw+(s<0?Math.PI:0));
    }
    this.volumes.add({x,z,w,d,top:h,role:'aquarium'});
  }
  wing(x,z,w,d,h){
    const c=this.c;
    this.loft(roundRect(w,d,[.3,.3,.3,.3]),[
      {y:0,out:-.06,tint:c.navy,kind:MAT.LISERE},{y:.16,out:-.06,tint:c.cream},{y:.18,out:0,tint:c.cream,kind:MAT.BETON},{y:h*.62,out:0,tint:c.navy,kind:MAT.LISERE},{y:h*.62+.34,out:0,tint:c.warm,kind:MAT.LUEUR},
      {y:h*.62+.4,out:0,tint:c.cream},{y:h-.08,out:0,tint:c.cream},{y:h,out:-.08,tint:c.cream}],this.matrix(x,0,z),{top:c.cream});
    this.volumes.add({x,z,w,d,top:h,role:'aile'});
  }
  // Tour-aquarium cylindrique.
  tower(x,z,r,h){
    const c=this.c,m=this.matrix(x,0,z),foot=Math.min(.7,h*.16),head=Math.min(.7,h*.16);
    this.loft(circle(r,28),[
      {y:0,out:0,tint:c.navy,kind:MAT.LISERE},{y:.14,out:0,tint:c.cream,kind:MAT.BETON},{y:foot-.1,out:0,tint:c.cream},{y:foot,out:-.1,tint:c.warm,kind:MAT.LUEUR},{y:foot+.05,out:-.1,tint:c.cream}],m);
    this.loft(circle(r,28),[
      {y:h-head-.06,out:-.1,tint:c.warm,kind:MAT.LUEUR},{y:h-head,out:-.1,tint:c.cream},{y:h-head+.08,out:0,tint:c.navy,kind:MAT.LISERE},{y:h-.2,out:0,tint:c.cream},{y:h-.07,out:0,tint:c.cream},{y:h,out:-.07,tint:c.cream}
    ],m,{top:c.deck,topKind:MAT.DALLE,topBorder:{width:.3,tint:c.cream}});
    const span=h-foot-head,side=new T.CylinderGeometry(r-.13,r-.13,span,28,1,true),uv=side.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*2*Math.PI*r);
    this.put(side,this.matrix(x,foot+span/2,z),c.water,MAT.UNI,'aquarium');side.dispose();
    for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;this.box(x+Math.sin(a)*(r-.06),h/2,z+Math.cos(a)*(r-.06),.2,span+.1,.12,c.cream,MAT.UNI,{yaw:a,c:.04});}
    for(let i=0;i<4;i++){const a=i*Math.PI/2+.4+Math.PI/4;
      if(c.gem){this.gem(x+Math.sin(a)*(r+.02),h-head*.45,z+Math.cos(a)*(r+.02),.2,c.accent,1.35);this.gem(x+Math.sin(a)*(r+.02),foot*.5,z+Math.cos(a)*(r+.02),.18,c.accent,1.35);}
      else this.box(x+Math.sin(a)*(r+.01),foot*.5,z+Math.cos(a)*(r+.01),.7,.14,.08,c.warm,MAT.LUEUR,{yaw:a,c:.03});}
    this.volumes.addRound(x,z,r,h);
  }
  // Arche à section rectangulaire entre deux pieds, flèche `rise`.
  arch(ax,az,bx,bz,y0,rise,w,h,tint=this.c.cream,taper=null){
    const pts=[],n=26;
    for(let i=0;i<=n;i++){const t=i/n;pts.push(new T.Vector3(ax+(bx-ax)*t,y0+rise*(1-Math.pow(Math.abs(2*t-1),2.4)),az+(bz-az)*t));}
    const side=new T.Vector3(bz-az,0,ax-bx).normalize();
    this.sweep(pts,side,w,h,tint,MAT.BETON,taper);
    this.sweep(pts,side,w+.06,h*.34,this.c.navy,MAT.LISERE,taper);
    this.sweep(pts.map(p=>p.clone().setY(p.y-h*.5)),side,w*.22,.08,this.c.warm,MAT.LUEUR,taper);
    return pts;
  }
}
const IDENTITY=new T.Matrix4();

// Contour fermé en plan, sens direct vu du dessus, avec normales sortantes.
export function roundRect(w,d,radii,segments=4){
  const out=[];
  [[1,1],[-1,1],[-1,-1],[1,-1]].forEach(([a,b],i)=>{
    const r=radii[i],start=i*Math.PI/2;
    for(let k=0;k<=segments;k++){
      const t=start+k/segments*Math.PI/2,nx=Math.cos(t),nz=Math.sin(t);
      out.push({x:a*(w/2-r)+nx*r,z:b*(d/2-r)+nz*r,nx,nz,r,a,b});
    }
  });
  return out.reverse();
}
export function circle(r,n){
  return Array.from({length:n},(_,i)=>{const t=-i/n*2*Math.PI,nx=Math.cos(t),nz=Math.sin(t);return {x:nx*r,z:nz*r,nx,nz};});
}
function chamferBox(w,h,d,c){
  const half=[w/2,h/2,d/2],pos=[],nor=[],idx=[],face={};
  for(let axis=0;axis<3;axis++)for(const s of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,base=pos.length/3;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const p=[0,0,0],n=[0,0,0];
      p[axis]=s*half[axis];p[u]=a*(half[u]-c);p[v]=b*(half[v]-c);n[axis]=s;
      const signs=[0,0,0];signs[axis]=s;signs[u]=a;signs[v]=b;
      face[axis+'|'+signs.join()]=pos.length/3;
      pos.push(...p);nor.push(...n);
    }
    s>0?idx.push(base,base+1,base+2,base,base+2,base+3):idx.push(base,base+2,base+1,base,base+3,base+2);
  }
  const tri=(a,b,e)=>{
    // Oriente chaque triangle vers l'extérieur.
    const P=i=>new T.Vector3().fromArray(pos,3*i),A=P(a),n=P(b).sub(A).cross(P(e).sub(A));
    n.dot(A.add(P(b)).add(P(e)))>0?idx.push(a,b,e):idx.push(a,e,b);
  };
  for(let axis=0;axis<3;axis++)for(const a of [-1,1])for(const b of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,at=(f,s)=>{const g=[0,0,0];g[axis]=s;g[u]=a;g[v]=b;return face[f+'|'+g.join()];};
    tri(at(u,-1),at(u,1),at(v,1));tri(at(u,-1),at(v,1),at(v,-1));
  }
  for(const a of [-1,1])for(const b of [-1,1])for(const e of [-1,1])tri(face['0|'+[a,b,e]],face['1|'+[a,b,e]],face['2|'+[a,b,e]]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setIndex(idx);
  return g;
}
const c_rock=(c,k)=>[c.rock,c.rockDark][k>.5?1:0];
function mergePlain(parts){
  const pos=[];
  for(const g of parts){const f=g.index?g.toNonIndexed():g;pos.push(...f.attributes.position.array);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));return g;
}
// Profil de couvert extrudé, base en y=0. `cap` ne garde qu'un chapeau épais qui suit la crête.
function coverGeometry(L,D,[a,b,e],style,cap=false){
  const x=L/2,t=L/6,s=new T.Shape(),k=cap?0:.05,top=[[-x+k,a-k]];
  if(style==='quai'){for(let i=1;i<12;i++){const u=-x+L*i/12,f=u<0?(u+2*t)/(2*t):u/(2*t);const m=q=>{const w=Math.max(0,Math.min(1,q));return w*w*(3-2*w);};top.push([u,(u<0?a+(b-a)*m(f):b+(e-b)*m(f))-k]);}}
  else if(style==='docks')top.push([-t-.12,a-k],[-t+.12,b-k],[t-.12,b-k],[t+.12,e-k]);
  else top.push([-x+.42,a-k],[-t-.3,a-k],[-t+.3,b-k],[t-.3,b-k],[t+.3,e-k],[x-.42,e-k]);
  top.push([x-k,e-k]);
  if(style==='prisme'){top[0]=[-x+k,a*.62];top[top.length-1]=[x-k,e*.62];}
  if(style==='docks'){top[0]=[-x+k,a*.86];top.splice(1,0,[-x+.22,a-k]);top[top.length-1]=[x-k,e*.86];top.splice(top.length-1,0,[x-.22,e-k]);}
  const thick=.17;
  s.moveTo(...(cap?[top[0][0],top[0][1]-thick]:[-x+k,0]));
  if(cap)for(const [u,v] of top.slice(1))s.lineTo(u,v-thick);else s.lineTo(x-k,0);
  for(const p of [...top].reverse())s.lineTo(...p);
  s.closePath();
  const bevel=cap?.05:.03,g=new T.ExtrudeGeometry(s,{depth:D-2*bevel,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:1,curveSegments:4}).translate(0,0,-D/2+bevel);
  const smooth=toCreasedNormals(g,.7);g.dispose();return smooth;
}
// Coquille Saint-Jacques : côtes rayonnantes, base au sol.
function shellGeometry(){
  const pos=[],idx=[],N=22,R=5;
  for(let j=0;j<=R;j++)for(let i=0;i<=N;i++){
    const u=i/N,a=(u*1.16-.08)*Math.PI,t=j/R,rim=1+.05*Math.cos(u*N*Math.PI*.9),q=t*rim,bump=Math.sin(Math.PI*Math.min(1,t*.96))*.55+.16*t*Math.cos(u*22*Math.PI/2);
    pos.push(-Math.cos(a)*q,Math.sin(a)*q+.12*(1-t),.05+bump);
  }
  for(let j=0;j<R;j++)for(let i=0;i<N;i++){const p=j*(N+1)+i;idx.push(p,p+N+1,p+1,p+1,p+N+1,p+N+2);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  if(g.attributes.normal.getZ(2*(N+1)+11)<0){for(let i=0;i<idx.length;i+=3)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];g.setIndex(idx);g.computeVertexNormals();}
  return g;
}
// Rosette de feuilles arquées, visibles des deux côtés.
function leafRosette(n,length,width,lift){
  const pos=[],nor=[],idx=[],S=3;
  for(const up of [1,-1])for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2+(i%2)*.2,c=Math.cos(a),s=Math.sin(a),k=1-.18*(i%3);
    const base=pos.length/3;
    for(let j=0;j<=S;j++){
      const t=j/S,reach=length*k*t,y=lift*length*k*(1.5*t-1.75*t*t),half=width*Math.sin(Math.PI*Math.min(1,t*.86+.12));
      for(const e of [-1,0,1]){
        pos.push(c*reach-s*half*e,y-Math.abs(e)*half*.35,s*reach+c*half*e);nor.push(-c*.25*up,up,-s*.25*up);
      }
    }
    for(let j=0;j<S;j++)for(const e of [0,1]){const q=base+3*j+e;up>0?idx.push(q,q+1,q+3,q+1,q+4,q+3):idx.push(q,q+3,q+1,q+1,q+3,q+4);}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setIndex(idx);
  return g;
}
function sprigGeometry(){
  const pos=[],nor=[],idx=[];
  const cone=(ax,ay,az,bx,by,bz,r0,r1)=>{
    const base=pos.length/3,dir=new T.Vector3(bx-ax,by-ay,bz-az).normalize(),u=new T.Vector3(1,0,.3).cross(dir).normalize(),v=dir.clone().cross(u);
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2,n=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a));
      pos.push(ax+n.x*r0,ay+n.y*r0,az+n.z*r0,bx+n.x*r1,by+n.y*r1,bz+n.z*r1);nor.push(n.x,n.y,n.z,n.x,n.y+.4,n.z);
    }
    for(let i=0;i<5;i++){const q=base+2*i,s=base+2*((i+1)%5);idx.push(q,s,q+1,s,s+1,q+1);}
    idx.push(base+1,base+3,base+5,base+1,base+5,base+7,base+1,base+7,base+9);
  };
  for(let i=0;i<4;i++){
    const a=i/4*Math.PI*2+.3,c=Math.cos(a),s=Math.sin(a),l=.5+.18*(i%3);
    cone(c*.06,0,s*.06,c*.4*l,l,s*.4*l,.1,.075);
    cone(c*.24*l,l*.6,s*.24*l,c*.75*l-s*.16,l*1.02,s*.75*l+c*.16,.07,.055);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setIndex(idx);
  return g;
}

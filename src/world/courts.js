import {RADIUS} from '../game/pvp.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/math.js';
import {reef} from './reef.js';

const V = T.Vector3, up = new V(0,1,0), ray = new T.Ray(), tmp = new V();
export const HALF_X=32, HALF_Z=40;
const towers=[
  [[18,5,2.4,3.8],[13,19,2,2.4],[-16,22,1.8,3.6],[-5,22,1.6,1.4]],
  [[19,11,2.2,3],[-17,18,2.4,4],[4,21,2.2,2],[-19,0,1.9,2.8]],
  [[16,13,2.6,4.2],[-18,9,2.2,2.2],[7,22,2,3.6],[-10,19,2,1.8]]
];
const layouts = [
  [[3,7,5,1.3,1.35],[9,4,3,8,3.2],[-12,9,6,3,1.5],[5,12,3,3,1.8],[-6,16,4,2,.75]],
  [[2,7,4,1.6,2.4],[7,0,3,9,1.4],[13,4,4,4,3],[-5,9,9,2,2.8],[10,14,6,3,1.6],[-4,16,3,3,2]],
  [[4,-7,3,4,3.4],[7,6,7,3,2.6],[13,-3,3,7,2],[-3,12,4,4,1.5],[10,15,2,6,3.5]]
];
export const MAPS = [
  ['lagon','Quai Azur','shallow','Trois voies. Les sources turquoise rechargent ton encre.',0x28ebde],
  ['recif','Docks Corail','reef','Utilise les tremplins latéraux pour déborder les adversaires.',0xff8261],
  ['siphon','Prisme Abyssal','abyss','Gravité réduite au centre. Survole les barricades.',0xb98aff]
].map(([id,name,sky,blurb,accent],i)=>({id,name,sky,blurb,accent,music:1+2*i,
  towers:towers[i].flatMap(([x,z,r,h])=>[[x,z,r,h],[-x,-z,r,h]]),
  blocks:layouts[i].flatMap(([x,z,w,d,h])=>x||z?[[x,z,w,d,h],[-x,-z,w,d,h]]:[[x,z,w,d,h]])}));

export class Arena {
  constructor(scene,map) {
    this.root = new T.Group();
    scene.add(this.root);
    this.map=map;
    this.drift=reef(this.root,map);
    this.springs=[];
    this.wells=[]; this.anchors=[]; this.pads=[]; this.boxes=[];
    this.boundsRadius=78;
    this.floor={center:new V(),vel:new V()};
    this.planets=[];
    this.baseMaterials=[0xff7121,0x3377ff].map(color=>new T.MeshBasicMaterial({color}));
    const shell=new T.MeshStandardMaterial({color:[0x265578,0x563855,0x38366b][map.music>>1],roughness:.48,metalness:.18});
    const trim=new T.MeshStandardMaterial({color:0xc2eced});
    const light=new T.MeshBasicMaterial({color:map.accent});
    const box=(x,y,z,w,h,d,m,r=0)=>{
      const mesh=new T.Mesh(r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),m);
      mesh.position.set(x,y,z); mesh.castShadow=mesh.receiveShadow=true;
      this.root.add(mesh); return mesh;
    };
    const solid=(x,z,w,d,h)=>this.boxes.push(new T.Box3(new V(x-w/2,-1,z-d/2),new V(x+w/2,h,z+d/2)));
    const sign=document.createElement('canvas');
    sign.width=1024;sign.height=160;
    const ctx=sign.getContext('2d');
    ctx.fillStyle='#06132b';ctx.fillRect(0,0,1024,160);
    ctx.fillStyle='#'+map.accent.toString(16).padStart(6,'0');
    ctx.fillRect(0,0,1024,8);ctx.fillRect(0,152,1024,8);
    ctx.font='italic 900 88px Fredoka, sans-serif';ctx.textAlign='center';
    ctx.fillText(map.name.toUpperCase(),512,109,900);
    const tex=new T.CanvasTexture(sign);
    tex.colorSpace=T.SRGBColorSpace;
    const marquee=new T.MeshBasicMaterial({map:tex});
    for(const [x,z,w,d,h] of map.blocks){
      solid(x,z,w,d,h);
      box(x,h/2,z,w,h,d,shell,.16);
      box(x,h-.16,z,w+.02,.12,d+.02,light,.055);
      box(x,h-.035,z,w,.1,d,trim,.04);
      for(const s of [-1,1]){
        for(const t of [-1,1]) box(x+s*(w/2-.24),h*.46,z+t*d/2,.22,h*.74,.08,trim,.03);
        for(let k=-1;k<=1;k++) box(x+k*.32,h*.45,z+s*d/2,.16,Math.min(.42,h*.34),.04,light).rotation.z=-.42;
        for(let k=-1;k<=1;k++) box(x+s*w/2,h*.45,z+k*.32,.04,Math.min(.42,h*.34),.16,light).rotation.x=.42;
      }
    }
    // Pressure tanks, reef nurseries and abyssal turbines share a circular footprint.
    const glass=new T.MeshPhysicalMaterial({color:map.accent,transparent:true,opacity:.32,roughness:.16,depthWrite:false});
    const gold=new T.MeshStandardMaterial({color:0xff9a32,metalness:.36,roughness:.3});
    const rng=mulberry32(map.music);
    for(const [x,z,r,h] of map.towers){
      const drum=(radius,y,height,mat)=>{
        const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,height,32),mat);
        mesh.position.set(x,y,z);
        mesh.castShadow=mat!==glass;
        this.root.add(mesh);
      };
      drum(r,h*.1,h*.2,shell);
      drum(r*.96,h*.515,h*.63,map.music===3?glass:trim);
      drum(r,h*.91,h*.18,shell);
      for(const k of [.2,.82,.96])drum(r+.015,h*k,.065,light);
      if(map.music===3){
        for(let i=0;i<9;i++){
          const a=i*2.4,dx=Math.sin(a)*r*.58,dz=Math.cos(a)*r*.58;
          const path=new T.CatmullRomCurve3([new V(x,h*.17,z),new V(x+dx,h*.42,z+dz),
            new V(x+dx*.7,h*.52,z+dz*.7),new V(x+dx,h*(.58+.22*rng()),z+dz)]);
          this.root.add(new T.Mesh(new T.TubeGeometry(path,10,.11,6),i%2?light:gold));
        }
      }else{
        const n=map.music===1?8:14;
        for(let i=0;i<n;i++){
          const a=i*Math.PI*2/n;
          const rib=box(x+Math.sin(a)*r*.96,h*.51,z+Math.cos(a)*r*.96,
            map.music===1?.26:.48,h*.62,.12,map.music===1?gold:shell,.04);
          rib.rotation.y=a;
          if(map.music===5)rib.rotateZ(.24);
        }
      }
      drum(r*.79,h+.01,.03,trim);
      drum(r*.56,h+.035,.035,shell);
      drum(r*.34,h+.06,.04,light);
    }
    // Raised gantries have open passages underneath and a landable upper deck.
    for(const side of [-1,1]){
      const x=side*18,z=-side*5;
      for(const t of [-1,1]){
        const a=x+t*3;
        solid(a,z,.65,1.3,4);
        box(a,2,z,.65,4,1.3,shell,.18);
        box(a,2,z,.69,2.6,.6,light,.12);
      }
      this.boxes.push(new T.Box3(new V(x-3.45,3.55,z-.8),new V(x+3.45,4.2,z+.8)));
      box(x,3.87,z,6.9,.65,1.6,trim,.24);
      for(const t of [-1,1])box(x,3.87,z+t*.8,6,.22,.04,light);
    }
    for(const s of [-1,1]){
      const teamMat=this.baseMaterials[s>0?0:1];
      const panel=new T.Mesh(new T.PlaneGeometry(13,2),marquee);
      panel.position.set(0,5,s*(HALF_Z-.35));
      panel.rotation.y=s>0?Math.PI:0;
      this.root.add(panel);
      for(const side of [true,false]){
        const x=side?s*(HALF_X+.5):0,z=side?0:s*(HALF_Z+.5),w=side?1:2*HALF_X+2,d=side?2*HALF_Z:1;
        solid(x,z,w,d,24);
        box(x,.8,z,w,1.6,d,shell);
        box(x,1.6,z,w+.06,.12,d+.06,side?light:teamMat);
        box(x,3.8,z,w,4.2,d,new T.MeshStandardMaterial({color:0x40bada,transparent:true,opacity:.14,depthWrite:false}));
        for(let k=-(side?HALF_Z:HALF_X);k<=(side?HALF_Z:HALF_X);k+=8) {
          const a=side?x:k,b=side?k:z;
          box(a,3,b,.6,6,.6,shell);
          box(a,5.95,b,.7,.35,.7,light);
        }
        box(x,6,z,w,.2,d,shell);
      }
      for(let j=0;j<20;j++){
        const h=3+18*rng(), a=rng()*Math.PI*2;
        const x=Math.cos(a)*64,z=Math.sin(a)*64;
        box(x*s,h/2-3,z*s,3,h,3,shell,.3);
        box(x*s,h-3,z*s,3.05,.25,3.05,light);
      }
      const source=new V(s*19,0,s*20);
      this.springs.push(source);
      const mint=new T.MeshBasicMaterial({color:0x4effce});
      for(const r of [1.72,1.95]){
        const halo=new T.Mesh(new T.TorusGeometry(r,.046,6,40),mint);
        halo.rotation.x=Math.PI/2;
        halo.position.copy(source);halo.position.y=.045;
        this.root.add(halo);
      }
      const drop=new T.Mesh(new T.OctahedronGeometry(.32),mint);
      drop.position.copy(source);drop.position.y=1.04;drop.scale.y=1.58;
      this.root.add(drop);
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2;
        box(source.x+Math.sin(a)*1.5,.07,source.z+Math.cos(a)*1.5,.1,.14,.45,mint).rotation.y=a;
      }
      const pos=new V(-s*12,0,s*13);
      this.pads.push({pos});
      for(const r of [1.1,1.45]){
        const ring=new T.Mesh(new T.TorusGeometry(r,.055,8,48),light);
        ring.rotation.x=Math.PI/2;ring.position.copy(pos);ring.position.y=.05;this.root.add(ring);
      }
      for(let j=0;j<3;j++)for(const t of [-1,1]){
        box(pos.x+t*.28,.05,pos.z+s*(j-1)*.52,.68,.07,.14,light).rotation.y=-s*t*.55;
      }
      for(const x of [-7,7]){
        const a=new V(x,7,s*7);
        this.anchors.push({pos:a});
        const hoop=new T.Mesh(new T.TorusGeometry(.68,.105,10,32),light);
        hoop.position.copy(a);this.root.add(hoop);
        box(x,7,s*7,.46,.46,.46,trim).rotation.z=.785;
      }
      if(map.music===3){
        const pos=new V(s*21,0,-s*16);
        this.pads.push({pos,flank:true});
        for(let i=-1;i<=1;i++)for(const t of [-1,1]){
          box(pos.x+t*.52,.06,pos.z+i*.65,1.17,.08,.2,light).rotation.y=s*t*.52;
        }
      }
    }

    // Suspended upper routes. The underside is solid, with room to run below.
    const height=[5.4,6.1,6.7][map.music>>1], span=[19,22,17][map.music>>1];
    const deck=(x,z,w,d,y)=>{
      this.boxes.push(new T.Box3(new V(x-w/2,y-.52,z-d/2),new V(x+w/2,y,z+d/2)));
      box(x,y-.26,z,w,.52,d,shell,.09);
      for(const sign of [-1,1]){
        box(x+sign*(w/2-.14),y+.008,z,.18,.018,d,light);
        box(x,y-.19,z+sign*d/2,w,.11,.08,light);
      }
    };
    for(const side of [-1,1]){
      const x=side*25.5;
      deck(x,0,7,span*2,height);
      deck(side*16.5,side*(span-4),11,4.6,height);
      const mid=map.music===3?0:side*5;
      deck(side*18,mid,8,4,height);
      for(const end of [-1,1]){
        const z=end*(span-2);
        solid(x,z,.92,1.3,height-.45);box(x,(height-.45)/2,z,.92,height-.45,1.3,trim);
        const point=new V(x,0,end*(span+4));
        this.pads.push({pos:point,upper:true});
        for(let i=0;i<3;i++)for(const t of [-1,1])
          box(x+t*.46,.055,point.z+end*(i-1)*.63,1.15,.095,.23,light).rotation.y=-end*t*.55;
        const anchor=new V(x,height+2.7,z);
        this.anchors.push({pos:anchor});
        const hoop=new T.Mesh(new T.TorusGeometry(.74,.105,8,26),light);
        hoop.position.copy(anchor);this.root.add(hoop);
        // Chest-high shields on the gallery.
        deck(x-side*2.35,end*9,1,4.5,height+.88);
        box(x-side*2.35,height+.21,end*9,1,.42,4.5,trim);
        this.boxes.at(-1).min.y=height;
        const bx=side*12,bz=end*28;
        solid(bx,bz,7,1.3,2.15);
        box(bx,1.075,bz,7,2.15,1.3,shell,.23);
        box(bx,2.09,bz,6.75,.12,1.17,light);
      }
    }
    if(map.music===3)deck(0,0,28,4,height);
    if(map.music===5)for(const side of [-1,1])deck(side*9,side*5,10,4,height);
    if(map.music===5){
      for(const radius of [10.8,11]){
        const zone=new T.Mesh(new T.TorusGeometry(radius,.05,6,72),light);
        zone.rotation.x=Math.PI/2;zone.position.y=.06;this.root.add(zone);
      }
    }
    box(0,-.55,0,2*HALF_X,1,2*HALF_Z,shell);
    // Keep glass separate so Three can sort it, batch the opaque scenery by material.
    const batches=new Map();
    for(const mesh of this.root.children){
      if(!mesh.isMesh||mesh.material.transparent)continue;
      if(!batches.has(mesh.material))batches.set(mesh.material,[]);
      batches.get(mesh.material).push(mesh);
    }
    for(const [material,meshes] of batches){
      if(meshes.length<2)continue;
      const geometries=meshes.map(mesh=>{
        mesh.updateMatrix();
        const geom=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
        return geom.applyMatrix4(mesh.matrix);
      });
      const merged=new T.Mesh(mergeGeometries(geometries),material);
      merged.castShadow=merged.receiveShadow=true;
      this.root.add(merged);
      meshes.forEach(mesh=>{mesh.removeFromParent();mesh.geometry.dispose();});
      geometries.forEach(geom=>geom.dispose());
    }
    this.zone=new T.Group();
    this.zoneColor=new T.MeshBasicMaterial({color:0xffffff});
    const marks=[new T.RingGeometry(RADIUS-.2,RADIUS,80).rotateX(-Math.PI/2).translate(0,.065,0)];
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      marks.push(new T.BoxGeometry(.145,i%6?.24:2.1,.145).translate(RADIUS*Math.sin(a),i%6?.12:1.05,RADIUS*Math.cos(a)));
    }
    this.zone.add(new T.Mesh(mergeGeometries(marks),this.zoneColor));
    marks.forEach(g=>g.dispose());
    this.zone.visible=false;this.root.add(this.zone);
  }
  setTeamColors(...cs){cs.forEach((c,i)=>this.baseMaterials[i].color.set(c));}
  update(time){this.drift(time);if(this.wells.some(w=>w.dead))this.wells=this.wells.filter(w=>!w.dead);}
  inSpring(p){return this.springs.some(s=>s.distanceToSquared(p)<4);}
  pickSpawn(team,rng=Math.random){
    const lane=[-24,-12,0,12,24][Math.floor(rng()*5)];
    return {pos:new V(lane*(team===1?1:-1),.56,team===1?35:-35),up:up.clone(),planet:this.floor};
  }
  padAt(p){return this.pads.find(a=>a.pos.distanceToSquared(p)<2.4);}
  padLaunchVelocity(a,out){
    if(a.upper)return out.set(0,20,-Math.sign(a.pos.z)*10);
    if(a.flank)return out.set(-Math.sign(a.pos.x)*7,15,-Math.sign(a.pos.z)*13);
    return out.set(-Math.sign(a.pos.x)*3,14,-Math.sign(a.pos.z)*11);
  }
  gravityAt(p,g){
    g.up=up;g.source=this.floor;
    g.strength=this.map.music===5&&p.x*p.x+p.z*p.z<121?15:24;
    g.acc.set(0,-g.strength,0);
    for(const w of this.wells){
      if(g.team===w.team)continue;
      const d=tmp.subVectors(w.pos,p).length();
      if(d<w.radius && d>.01)g.acc.addScaledVector(tmp,w.pull/d);
    }
    return g;
  }
  resolveSphere(p,v,r,u,c){
    c.grounded=false;c.planet=null;c.killed=false;c.impact=Math.max(0,-v.y);
    let floor=0;
    for(const [x,z,radius,h] of this.map.towers){
      const dx=p.x-x,dz=p.z-z,dist=Math.hypot(dx,dz);
      if(dist>=radius+r||p.y>=h+r)continue;
      if(p.y>=h+r-.38&&v.y<=0){floor=Math.max(floor,h);continue;}
      const nx=dist?dx/dist:1,nz=dist?dz/dist:0;
      p.x=x+nx*(radius+r);p.z=z+nz*(radius+r);
      const inward=Math.min(0,nx*v.x+nz*v.z);
      v.x-=nx*inward;v.z-=nz*inward;
    }
    for(const b of this.boxes){
      const a=b.min,m=b.max;
      if(p.x<a.x-r||p.x>m.x+r||p.z<a.z-r||p.z>m.z+r)continue;
      if(p.y+r<=a.y)continue;
      if(a.y>0&&p.y+r<a.y+.35&&v.y>0){p.y=a.y-r;v.y=0;continue;}
      if(p.y>=m.y+r-.38 && v.y<=0){floor=Math.max(floor,m.y);continue;}
      if(p.y>=m.y+r)continue;
      const dx=p.x-(a.x+m.x)/2,dz=p.z-(a.z+m.z)/2;
      const px=(m.x-a.x)/2+r-Math.abs(dx),pz=(m.z-a.z)/2+r-Math.abs(dz);
      if(px<pz){p.x+=Math.sign(dx)*px;if(dx*v.x<0)v.x=0;}
      else {p.z+=Math.sign(dz)*pz;if(dz*v.z<0)v.z=0;}
    }
    if(p.y<=floor+r && v.y<=0){p.y=floor+r;v.y=0;c.grounded=true;c.normal.copy(up);}
    return c;
  }
  raycast(o,d,max=200,anchors=false){
    ray.set(o,d);
    let t=d.y<0?-o.y/d.y:Infinity, kind='planet', hit=null, anchor=null;
    if(t>max||t<0)t=Infinity;
    for(const b of this.boxes){
      if(!ray.intersectBox(b,tmp))continue;
      const l=o.distanceTo(tmp);
      if(l<t && l<=max){hit=b;t=l;kind='obstacle';}
    }
    let roundNormal=null;
    for(const [x,z,r,h] of this.map.towers){
      const dx=o.x-x,dz=o.z-z,A=d.x*d.x+d.z*d.z,B=dx*d.x+dz*d.z;
      const disc=B*B-A*(dx*dx+dz*dz-r*r);
      if(disc<0)continue;
      const side=A>1e-8?(-B-Math.sqrt(disc))/A:Infinity;
      const y=o.y+side*d.y;
      if(side>=0&&side<t&&side<=max&&y>=0&&y<=h){
        t=side;kind='obstacle';hit=null;
        roundNormal=new V(dx+d.x*t,0,dz+d.z*t).normalize();
      }
      const cap=d.y<0?(h-o.y)/d.y:Infinity;
      if(cap>=0&&cap<t&&cap<=max&&(dx+d.x*cap)**2+(dz+d.z*cap)**2<=r*r){
        t=cap;kind='obstacle';hit=null;roundNormal=null;
      }
    }
    if(anchors)for(const a of this.anchors){
      const l=o.distanceTo(a.pos);
      if(l<t && l<max && ray.distanceToPoint(a.pos)<1.4){anchor=a;kind='anchor';t=l;}
    }
    if(!Number.isFinite(t))return null;
    const point=anchor?anchor.pos.clone():ray.at(t,new V()),normal=roundNormal||up.clone();
    if(hit&&!anchor)for(const k of ['x','y','z']){
      if(Math.abs(point[k]-hit.min[k])<.001||Math.abs(point[k]-hit.max[k])<.001){
        normal.set(0,0,0);normal[k]=-Math.sign(d[k]);break;
      }
    }
    return {point,normal,kind,planet:this.floor,t,anchor};
  }
  lineOfSight(a,b){return !this.raycast(a,b.clone().sub(a).normalize(),a.distanceTo(b)-.04);}
  dispose(){
    this.root.removeFromParent();
    this.root.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose();}});
  }
}

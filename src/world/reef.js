import * as T from 'three';
import {mulberry32} from '../util/math.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V=T.Vector3;
export function reef(scene,map){
  const rng=mulberry32(135+map.music);
  const glow=new T.MeshBasicMaterial({color:map.accent});
  const dark=new T.MeshStandardMaterial({color:0x183458});
  const coral=new T.MeshStandardMaterial({color:[0x17bcc7,0xff585a,0x985aff][map.music>>1],roughness:.4});
  const pearl=new T.MeshStandardMaterial({color:0xffe6bc,emissive:0xff7755,emissiveIntensity:.3});
  const add=(geo,m,x,y,z,parent=scene)=>{
    const o=new T.Mesh(geo,m);
    o.position.set(x,y,z);parent.add(o);return o;
  };
  // Sculpted antler corals outside the collision walls. Static geometry is batched by Arena.
  for(let i=0;i<38;i++){
    const a=2*Math.PI*i/38,x=61*Math.cos(a),z=69*Math.sin(a);
    const h=(4+9*rng())*(map.music===3?1.4:1);
    add(new T.DodecahedronGeometry(4),dark,x,-1,z).scale.y=.6;
    for(let j=-1;j<=1;j++){
      const end=new V(x+Math.cos(a+.7)*j*4,h*(1-.23*Math.abs(j)),z+Math.sin(a+.7)*j*4);
      const mid=new V(x+j*1.6,h*.5,z+j*1.3);
      const path=new T.CatmullRomCurve3([new V(x,0,z),mid,end.clone().lerp(mid,.36).add(new V(-j,0,1.1)),end]);
      add(new T.TubeGeometry(path,8,.35+(.5*rng()),6),i%3?coral:dark,0,0,0);
      add(new T.IcosahedronGeometry(.66,1),i%2?glow:pearl,...end.toArray());
    }
  }
  // Two shoals drift above the glass on the long sides of the arena.
  const schools=[];
  const drifting=new T.Group();scene.add(drifting);
  for(const s of [-1,1]){
    const pieces=[];
    for(let i=0;i<22;i++){
      const x=rng()*4,y=rng()*4,z=rng()*17,k=.24+.36*rng();
      pieces.push(new T.SphereGeometry(k,8,5).scale(.48,.65,1.7).translate(x,y,z));
      pieces.push(new T.ConeGeometry(k*.75,k*1.25,4).rotateX(s*Math.PI/2).translate(x,y,z-s*k*1.7));
    }
    const fish=add(mergeGeometries(pieces),s>0?pearl:coral,s*46,6,-5,drifting);

    schools.push(fish);
    for(const geo of pieces)geo.dispose();
  }
  return time=>schools.forEach((f,i)=>{
    const t=time*.18+i*Math.PI;
    f.position.z=(i?1:-1)*Math.sin(t)*18-9;
    f.position.y=6+Math.sin(t*1.9)*.95;
  });
}


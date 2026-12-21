import {RADIUS} from '../game/pvp.js';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {reef} from './reef.js';
import {MAPS,HALF_X,HALF_Z,LANES} from './plans.js';
import {MAT} from './kit.js';
import {buildArchitecture} from './architecture.js';
import {paintMaterial,glassMaterial,aquariumMaterial} from './materials.js';
export {MAPS,HALF_X,HALF_Z};

const V = T.Vector3, up = new V(0,1,0), tmp = new V();

export class Arena {
  constructor(scene,map) {
    this.root = new T.Group();
    scene.add(this.root);
    this.map=map;
    const art=import.meta.glob('./reef*.webp',{eager:true,import:'default'});
    const backdrop=new T.TextureLoader().load(art['./reef'+(map.music>>1)+'.webp']);
    backdrop.colorSpace=T.SRGBColorSpace;
    backdrop.wrapS=T.MirroredRepeatWrapping;
    backdrop.repeat.x=4;
    const skyline=new T.Mesh(new T.CylinderGeometry(94,94,52,80,1,true),
      new T.MeshBasicMaterial({map:backdrop,side:T.BackSide,fog:false}));
    // Blend the skyline into the water above. Hide until the texture has decoded.
    skyline.material.transparent=true;skyline.material.depthWrite=false;skyline.renderOrder=-5;
    skyline.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= 1.0-smoothstep(0.73,1.0,vMapUv.y);');
    };
    skyline.visible=false;
    backdrop.onUpdate=()=>{skyline.visible=true};
    this.backdrop=skyline;
    skyline.position.y=12;skyline.scale.x=-1;this.root.add(skyline);
    this.drift=reef(this.root,map);
    this.boundsRadius=78;
    this.floor={center:new V(),vel:new V()};
    this.planets=[];this.wells=[];
    // Les teintes d'équipe portent la bande du parapet et les marques au sol de chaque base.
    this.baseMaterials=[0xff7121,0x3377ff].map(color=>new T.MeshBasicMaterial({color}));
    this.glassAreas=map.glassAreas;
    batchByMaterial(this.root);

    const {volumes,kit,palette}=buildArchitecture(map);
    this.volumes=volumes;
    this.springs=map.springs.map(([x,z])=>new V(x,0,z));
    this.anchors=map.anchors.map(([x,y,z])=>({pos:new V(x,y,z)}));
    this.pads=map.pads.map(({x,z,to,kind})=>{
      const pos=new V(x,0,z),target=new V(...to);
      return {pos,target,[kind]:true,velocity:launchVelocity(pos,target)};
    });
    this._signals(kit,palette);
    for(const [key,batch] of kit.batches){
      const material=key.startsWith('peint')?(this.paint??=paintMaterial()):key==='verre'?glassMaterial():aquariumMaterial();
      const mesh=new T.Mesh(batch.geometry(),material);
      mesh.name='arene-'+key;
      mesh.castShadow=mesh.receiveShadow=key!=='verre';
      if(key==='verre')mesh.renderOrder=2;
      this.root.add(mesh);
    }
    this._teamMarks();
    this._sign(map);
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
    this.pin=new T.Mesh(new T.OctahedronGeometry(.32),new T.MeshBasicMaterial({color:0xffe083,depthTest:false,depthWrite:false,transparent:true,fog:false}));
    this.pin.scale.y=1.6;this.pin.renderOrder=800;this.pin.visible=false;
    this.root.add(this.pin);
  }
  // Tremplins, ancres, sources et balise centrale, dans les mêmes lots que le décor.
  _signals(kit,c){
    const ring=(x,y,z,r,t,tint,flat=true,kind=MAT.LUEUR)=>{
      const g=new T.TorusGeometry(r,t,6,32);
      kit.put(g,kit.matrix(x,y,z,0,flat?Math.PI/2:0),tint,kind);g.dispose();
    };
    const disc=(x,z,r,h,tint,kind)=>{const g=new T.CylinderGeometry(r,r+.12,h,28);kit.put(g,kit.matrix(x,h/2,z),tint,kind);g.dispose();};
    for(const p of this.pads){
      const {x,z}=p.pos,tint=p.high?c.yellow:c.accent,yaw=Math.atan2(p.target.x-x,p.target.z-z);
      disc(x,z,1.6,.07,c.navy,MAT.UNI);ring(x,.08,z,1.5,.06,tint);ring(x,.08,z,1.05,.04,tint);
      // Chevrons orientés vers le point de chute.
      for(let i=0;i<3;i++)for(const s of [-1,1]){
        const u=s*.3,v=(i-1)*.5;
        kit.plate(x+u*Math.cos(yaw)+v*Math.sin(yaw),.1,z-u*Math.sin(yaw)+v*Math.cos(yaw),.72,.05,.16,tint,MAT.LUEUR,yaw+s*.6);
      }
    }
    for(const {pos} of this.anchors){
      ring(pos.x,pos.y,pos.z,.78,.12,c.yellow,false);
      kit.box(pos.x,pos.y+1.05,pos.z,.34,.5,.34,c.cream,MAT.UNI,{c:.08});
      kit.box(pos.x,pos.y,pos.z,.34,.34,.34,c.accent,MAT.LUEUR,{yaw:.785,roll:.785,c:.04});
    }
    for(const {x,z} of this.springs){
      disc(x,z,1.95,.08,c.cream,MAT.UNI);disc(x,z,1.66,.1,c.water,MAT.LUEUR);ring(x,.1,z,1.75,.07,c.navy,true,MAT.UNI);ring(x,.12,z,.9,.03,0xffffff);
    }
    const y=17,round=new T.Euler();
    const part=(g,tint,kind,x=0,dy=0,z=0,rot=round)=>{kit.put(g,new T.Matrix4().makeRotationFromEuler(rot).setPosition(x,y+dy,z),tint,kind);g.dispose();};
    if(this.map.style==='quai'){
      part(new T.TorusGeometry(2.5,.16,8,40),c.yellow,MAT.METAL);part(new T.TorusGeometry(2.05,.07,6,40),c.accent,MAT.LUEUR);
      part(new T.CylinderGeometry(.6,.6,.8,16),c.cream,MAT.UNI,0,0,0,new T.Euler(Math.PI/2,0,0));
      for(let i=0;i<8;i++){const a=i*Math.PI/4;part(new T.CylinderGeometry(.08,.13,3.2,8),c.yellow,MAT.METAL,1.7*Math.sin(a),1.7*Math.cos(a),0,new T.Euler(0,0,-a));}
    }else if(this.map.style==='docks'){
      kit.box(0,y,0,.55,4.6,.55,c.cream,MAT.UNI,{c:.12});kit.box(0,y+1.6,0,3.4,.38,.5,c.coral[0],MAT.UNI,{c:.1});
      part(new T.TorusGeometry(.75,.18,8,28),c.coral[0],MAT.UNI,0,2.8);
      const curve=new T.CatmullRomCurve3([-3,-2,-1,0,1,2,3].map(x=>new V(x,-2.3+.23*x*x,0)));
      part(new T.TubeGeometry(curve,24,.26,8),c.cream,MAT.UNI);
      for(const s of [-1,1])part(new T.ConeGeometry(.6,1.4,5),c.coral[0],MAT.UNI,3*s,0,0,new T.Euler(0,0,-s*.55));
    }else{
      const gem=new T.OctahedronGeometry(1.8);gem.scale(1,1.6,1);part(gem,c.accent,MAT.LUEUR);
      for(const s of [-1,1])part(new T.TorusGeometry(3.1,.13,8,44),c.yellow,MAT.METAL,0,0,0,new T.Euler(s*.84,0,0));
      // Limite du puits de faible gravité : pointillé distinct du cercle de capture.
      for(let i=0;i<32;i++){const a=(i+.5)*Math.PI/16;kit.plate(10.9*Math.sin(a),.03,10.9*Math.cos(a),1.3,.05,.2,c.accent,MAT.LUEUR,a);}
    }
  }
  _teamMarks(){
    for(const s of [1,-1]){
      const parts=[],add=(x,y,z,w,h,d)=>parts.push(new T.BoxGeometry(w,h,d).translate(x,y,z));
      add(0,1.42,s*(HALF_Z-.06),2*HALF_X,.22,.12);
      add(0,3.72,s*35.98,41,.16,.14);                       // liseré du hall
      for(const x of LANES)add(x,.02,s*39.4,3.2,.05,.24);
      for(const side of [-1,1]){add(side*(HALF_X-.06),1.42,s*47,.12,.22,20);add(side*21.02,3.72,s*41.5,.14,.16,10);}
      const mesh=new T.Mesh(mergeGeometries(parts),this.baseMaterials[s>0?0:1]);
      parts.forEach(g=>g.dispose());this.root.add(mesh);
    }
  }
  _sign(map){
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=160;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#1b2a66';ctx.fillRect(0,0,1024,160);
    ctx.fillStyle='#fff4dd';
    ctx.font='900 92px Fredoka, sans-serif';ctx.textAlign='center';
    ctx.fillText(map.name.toUpperCase(),512,112,900);
    const tex=new T.CanvasTexture(canvas);
    tex.colorSpace=T.SRGBColorSpace;
    // Face à l'arène, sur le fronton de chaque hall.
    const panels=[1,-1].map(s=>new T.PlaneGeometry(12.8,2).rotateY(s>0?Math.PI:0).translate(0,6,s*47.4));
    this.root.add(new T.Mesh(mergeGeometries(panels),new T.MeshBasicMaterial({map:tex})));
    panels.forEach(g=>g.dispose());
  }
  setTeamColors(...cs){cs.forEach((c,i)=>this.baseMaterials[i].color.set(c));}
  update(time){if(this.backdrop.material.map.image)this.backdrop.visible=true;this.drift(time);this.school?.(time);if(this.wells.some(w=>w.dead))this.wells=this.wells.filter(w=>!w.dead);}
  inSpring(p){return this.springs.some(s=>s.distanceToSquared(p)<4);}
  pickSpawn(team,rng=Math.random){
    const lane=LANES[Math.floor(rng()*LANES.length)];
    return {pos:new V(lane*(team===1?1:-1),.56,team===1?41:-41),up:up.clone(),planet:this.floor};
  }
  padAt(p){return this.pads.find(a=>a.pos.distanceToSquared(p)<2.4);}
  padLaunchVelocity(a,out){return out.copy(a.velocity);}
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
  resolveSphere(p,v,r,u,c){return this.volumes.resolveSphere(p,v,r,c);}
  raycast(o,d,max=200,anchors=false){
    const cast=this.volumes.cast;
    let t=this.volumes.trace(o.x,o.y,o.z,d.x,d.y,d.z,max),anchor=null;
    if(anchors)for(const a of this.anchors){
      const along=tmp.subVectors(a.pos,o).dot(d),l=tmp.length();
      if(along>0&&l<t&&l<max&&l*l-along*along<1.96){anchor=a;t=l;}
    }
    if(t===Infinity)return null;
    const point=anchor?anchor.pos.clone():o.clone().addScaledVector(d,t);
    const normal=anchor?up.clone():new V(cast.nx,cast.ny,cast.nz);
    return {point,normal,kind:anchor?'anchor':cast.solid?'obstacle':'planet',planet:this.floor,t,anchor};
  }
  lineOfSight(a,b){return this.volumes.clear(a,b);}
  dispose(){
    this.root.removeFromParent();
    this.root.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose();}});
  }
}

// Tir balistique (gravité 24) culminant 2,6 m au-dessus du plus haut des deux points.
function launchVelocity(from,to){
  const y=.55,apex=Math.max(y,to.y+.55)+2.6,vy=Math.sqrt(48*(apex-y)),time=vy/24+Math.sqrt(2*(apex-to.y-.55)/24);
  // La traînée horizontale de l'air (0,08/s) est compensée.
  const k=(1-Math.exp(-.08*time))/.08;
  return new V((to.x-from.x)/k,vy,(to.z-from.z)/k);
}
// Le récif lointain arrive en petits morceaux : un lot par matériau.
function batchByMaterial(root){
  const batches=new Map();
  for(const mesh of root.children){
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.material.transparent)continue;
    if(!batches.has(mesh.material))batches.set(mesh.material,[]);
    batches.get(mesh.material).push(mesh);
  }
  for(const [material,meshes] of batches){
    if(meshes.length<2)continue;
    const indexed=meshes.every(m=>m.geometry.index);
    const geometries=meshes.map(mesh=>{
      mesh.updateMatrix();
      const geom=!indexed&&mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry;
      return geom.applyMatrix4(mesh.matrix);
    });
    root.add(new T.Mesh(mergeGeometries(geometries),material));
    meshes.forEach(mesh=>{mesh.removeFromParent();mesh.geometry.dispose();});
    geometries.forEach(geom=>geom.dispose());
  }
}

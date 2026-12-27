import {RADIUS} from '../game/pvp.js';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {reef} from './reef.js';
import {MAPS,HALF_X,HALF_Z,LANES,launchVelocity} from './plans.js';
import {MAT} from './kit.js';
import {GLOBAL_UNIFORMS} from '../render/shaderMods.js';
import {buildArchitecture,TRIM} from './architecture.js';
import {Wet} from './wet.js';
import {WET} from '../render/wet.js';
import {paintMaterial,glassMaterial,aquariumMaterial} from './materials.js';
export {MAPS,HALF_X,HALF_Z};

const V = T.Vector3, up = new V(0,1,0), tmp = new V();
const drift={m:new T.Matrix4(),q:new T.Quaternion(),p:new V(),s:new V()};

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
    reef(this.root,map);
    this.boundsRadius=78;
    this.floor={center:new V(),vel:new V()};
    this.planets=[];this.wells=[];
    // Les teintes d'équipe portent la bande du parapet et les marques au sol de chaque base.
    this.baseMaterials=[0xff7121,0x3377ff].map(color=>new T.MeshBasicMaterial({color}));
    this.glassAreas=map.glassAreas;
    batchByMaterial(this.root);

    const {volumes,kit,palette}=buildArchitecture(map);
    this.volumes=volumes;
    this.wet=new Wet();this.wet.clear();this.waves=[];
    this.springs=map.springs.map(([x,z])=>new V(x,0,z));
    this.anchors=map.anchors.map(([x,y,z])=>({pos:new V(x,y,z)}));
    this.pads=map.pads.map(({x,z,to,kind})=>{
      const pos=new V(x,0,z),target=new V(...to);
      return {pos,target,[kind]:true,velocity:launchVelocity(pos,target)};
    });
    this._signals(kit,palette);
    for(const [key,batch] of kit.batches){
      const material=key.startsWith('peint')?(this.paint??=paintMaterial(TRIM[map.style])):key==='verre'?glassMaterial():aquariumMaterial();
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
    const style=this.map.style;
    for(const p of this.pads){
      const {x,z}=p.pos,tint=p.high?c.warm:c.accent,yaw=Math.atan2(p.target.x-x,p.target.z-z);
      disc(x,z,1.72,.07,c.cream,MAT.BETON);disc(x,z,1.5,.1,c.navyDark,MAT.UNI);ring(x,.1,z,1.5,.07,c.navy,true,MAT.LISERE);ring(x,.115,z,1.26,.05,tint);
      // Griffes et témoins lumineux autour du plateau.
      for(let i=0;i<6;i++){
        const a=yaw+i*Math.PI/3+.52,q=i%2;
        kit.box(x+Math.sin(a)*1.72,.1,z+Math.cos(a)*1.72,q?.5:.62,q?.12:.2,q?.14:.42,q?tint:c.navy,q?MAT.LUEUR:MAT.LISERE,{yaw:a,c:.04});
      }
      // Chevrons orientés vers le point de chute.
      for(let i=0;i<2;i++)for(const s of [-1,1]){
        const u=s*.3,v=(i-.5)*.62;
        kit.plate(x+u*Math.cos(yaw)+v*Math.sin(yaw),.125,z-u*Math.sin(yaw)+v*Math.cos(yaw),.78,.04,.2,0xffffff,MAT.LUEUR,yaw+s*.6);
      }
    }
    for(const {pos} of this.anchors){
      // Poulie d'ancrage du grappin : bague dorée, croissants et losange lumineux.
      ring(pos.x,pos.y,pos.z,.78,.12,c.rail,false,MAT.LISERE);ring(pos.x,pos.y,pos.z,.6,.035,c.accent,false);
      kit.box(pos.x,pos.y+1.05,pos.z,.34,.5,.34,c.cream,MAT.BETON,{c:.08});kit.box(pos.x,pos.y+1.34,pos.z,.46,.12,.46,c.navy,MAT.LISERE,{c:.04});
      kit.gem(pos.x,pos.y,pos.z,.26,c.accent,1.4);
      for(const s of [-1,1])kit.box(pos.x+s*.86,pos.y,pos.z,.2,.5,.16,c.navy,MAT.LISERE,{c:.05});
    }
    this.floaters=[];
    for(const {x,z} of this.springs){
      disc(x,z,1.98,.07,c.cream,MAT.BETON);disc(x,z,1.62,.1,c.water,MAT.LUEUR);ring(x,.09,z,1.72,.1,c.navy,true,MAT.LISERE);ring(x,.12,z,.9,.03,0xffffff);ring(x,.12,z,.5,.03,0xffffff);
      for(let i=0;i<4;i++){const a=i*Math.PI/2+.785;kit.gem(x+Math.sin(a)*1.98,.12,z+Math.cos(a)*1.98,.13,c.accent,1);}
      this.floaters.push({x,y:2.15,z,s:.42,spin:.9,bob:.12});
    }
    const y=17,round=new T.Euler();
    const part=(g,tint,kind,x=0,dy=0,z=0,rot=round)=>{kit.put(g,new T.Matrix4().makeRotationFromEuler(rot).setPosition(x,y+dy,z),tint,kind);g.dispose();};
    const crownRing=(r,t,dy,tint,kind)=>part(new T.TorusGeometry(r,t,8,48),tint,kind,0,dy,0,new T.Euler(Math.PI/2,0,0));
    for(const s of [-1,1])for(const q of [-1,1])kit.box(s*2.6,y+6.8,q*2.6,.12,7.4,.12,c.steel??c.navy,MAT.METAL,{c:.03});
    crownRing(3.9,.42,3,c.cream,MAT.BETON);crownRing(4.02,.16,3.25,c.navy,MAT.LISERE);crownRing(3.6,.12,2.62,c.warm,MAT.LUEUR);
    if(style==='quai'){
      // Lustre-aquarium suspendu.
      const tube=new T.CylinderGeometry(2.3,2.3,5,28,1,true),uv=tube.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*14.4);
      kit.put(tube,kit.matrix(0,y+.4,0),c.water,MAT.UNI,'aquarium');tube.dispose();
      crownRing(2.4,.24,-2.1,c.navy,MAT.LISERE);part(new T.SphereGeometry(2.35,24,8,0,6.2832,Math.PI/2,Math.PI/2).scale(1,.5,1),c.panel,MAT.ECAILLE,0,-2.1);
      for(let i=0;i<4;i++){const a=i*Math.PI/2;kit.gem(Math.sin(a)*2.55,y-2.1,Math.cos(a)*2.55,.34,c.accent);}
      kit.gem(0,y-3.9,0,.5,c.accent);
    }else if(style==='docks'){
      // Réacteur thermique suspendu dans sa cage d'acier.
      for(const [r,dy] of [[2.7,.8],[2.7,-1.4]]){crownRing(r,.2,dy,c.navy,MAT.LISERE);crownRing(r-.22,.07,dy-.1,c.warm,MAT.LUEUR);}
      for(let i=0;i<6;i++){const a=i*Math.PI/3;kit.box(Math.sin(a)*2.7,y+.6,Math.cos(a)*2.7,.34,5,.34,c.navy,MAT.LISERE,{yaw:a,c:.08});}
      part(new T.CylinderGeometry(.75,.75,4.4,20),0xff6a48,MAT.LUEUR,0,0);for(const dy of [-1.2,0,1.2])crownRing(1.05,.12,dy,0xffb088,MAT.LUEUR);
      part(new T.ConeGeometry(1.5,1.3,20),c.navy,MAT.LISERE,0,-2.9,0,new T.Euler(Math.PI,0,0));
    }else{
      // Grand cristal et ses éclats, qui flottent sous la couronne.
      this.floaters.push({x:0,y:y-1.2,z:0,s:1.5,spin:.16,bob:.3,tall:2.1});
      for(let i=0;i<9;i++){const a=i*.698,r=2.7+(i%3)*.9;this.floaters.push({x:Math.sin(a)*r,y:y-2.4+(i%4)*1.1,z:Math.cos(a)*r,s:.32+.14*(i%3),spin:.5+.1*i,bob:.3,tall:1.7});}
      // Limite du puits de faible gravité : anneau segmenté distinct du cercle de capture.
      for(let i=0;i<12;i++){const a=(i+.5)*Math.PI/6;for(const k of [-.13,0,.13])kit.plate(10.9*Math.sin(a+k),.03,10.9*Math.cos(a+k),1.5,.05,.34,c.accent,MAT.LUEUR,a+k);}
    }
    this._floaters(c);
  }
  /** Cristaux animés (sources, grand cristal) : un seul lot instancié. */
  _floaters(c){
    const cut=new T.CylinderGeometry(.62,.62,.8,6,1,true),top=new T.ConeGeometry(.62,.8,6,1,true).translate(0,.8,0),low=new T.ConeGeometry(.62,.8,6,1,true).rotateX(Math.PI).translate(0,-.8,0);
    const flat=mergeGeometries([cut,top,low].map(g=>{const f=g.toNonIndexed();f.computeVertexNormals();return f;}));
    const m=new T.MeshStandardMaterial({color:c.accent,roughness:.08,metalness:0,emissive:c.accent,emissiveIntensity:.75,transparent:true,opacity:.86});
    m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),1.6);totalEmissiveRadiance+=vec3(1.)*edge*.75;');};
    this.gems=new T.InstancedMesh(flat,m,this.floaters.length);this.gems.frustumCulled=false;this.gems.name='cristaux';
    this.root.add(this.gems);
    // Colonne d'eau lumineuse au-dessus des sources.
    const beams=this.springs.map(({x,z})=>new T.CylinderGeometry(.42,1.05,1.9,18,1,true).translate(x,1.05,z)),bg=mergeGeometries(beams);
    this.beam=new T.Mesh(bg,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,uniforms:{uTime:GLOBAL_UNIFORMS.uTime,uTint:{value:new T.Color(c.accent)}},
      vertexShader:'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform float uTime;uniform vec3 uTint;varying vec2 vU;void main(){float s=.5+.5*sin(vU.x*50.+sin(vU.y*6.-uTime*2.));gl_FragColor=vec4(uTint*(.12+.3*s)*pow(1.-vU.y,1.3),1.);}'}));
    this.beam.name='colonnes';this.root.add(this.beam);
    this._drift(0);
  }
  _drift(t){
    const m=drift.m;
    this.floaters.forEach((f,i)=>{
      drift.q.setFromAxisAngle(up,t*f.spin+i);drift.p.set(f.x,f.y+Math.sin(t*1.1+i*1.7)*f.bob,f.z);drift.s.set(f.s,f.s*(f.tall??1.25),f.s);
      this.gems.setMatrixAt(i,m.compose(drift.p,drift.q,drift.s));
    });
    this.gems.instanceMatrix.needsUpdate=true;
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
  setTeamColors(...cs){WET.uWetA.value.set(cs[0]);WET.uWetB.value.set(cs[1]);cs.forEach((c,i)=>this.baseMaterials[i].color.set(c));}
  // Emprises alignées des volumes, pour les ombres de contact du sol. Les pièces en biais n'y figurent pas.
  get boxes(){
    return this.volumes.solids.filter(o=>Math.abs(o.c*o.s)<1e-6)
      .map(o=>({min:{x:o.minX,y:o.minY,z:o.minZ},max:{x:o.maxX,y:o.maxY,z:o.maxZ}}));
  }
  update(time){if(this.backdrop.material.map.image)this.backdrop.visible=true;this._drift(time);this.school?.(time);if(this.wells.some(w=>w.dead))this.wells=this.wells.filter(w=>!w.dead);}
  inSpring(p){return this.springs.some(s=>s.distanceToSquared(p)<4);}
  pickSpawn(team,rng=Math.random,duel=false){
    if(duel){ // un contre un : on repart près du milieu, de son côté, là où un corps tient debout
      const s=team===1?1:-1,p=new V(),q=new V();
      for(let i=0;i<40;i++){
        p.set((rng()-.5)*36,.56,s*(17+rng()*9));q.copy(p);this.resolveSphere(q,tmp.set(0,0,0),.55,up,{});
        if(q.distanceTo(p)<.03&&!this.raycast(p,up,2.4))return {pos:p,up:up.clone(),planet:this.floor};
      }
    }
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
  /** Passages du Tunnel d'eau : sortie dégagée, à un étage d'écart au plus, jamais dans la base adverse. */
  tunnelAllowed(from,to,team){
    const d=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
    return d>=2&&d<=10&&Math.abs(to.y-from.y)<=4.6&&(team===1?to.z>-33:to.z<33)&&!this.volumes.blocked(to.x,to.y+.6,to.z,.5);
  }
  lineOfSight(a,b){return this.volumes.clear(a,b);}
  dispose(){
    this.root.removeFromParent();
    this.root.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose();}});
  }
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

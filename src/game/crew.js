import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export const CREW=[
  ['Volt','#ff7418','Survolté','Ses mouvements se rechargent 15 % plus vite.'],
  ['Perle','#4df8b7','Soin marin','Hors combat, ses soins remontent deux fois plus vite.'],
  ['Atlas','#396aff','Carapace','Les tirs et les explosions lui infligent 18 % de dégâts en moins.'],
  ['Nimbus','#bb9cff','Apesanteur','Un troisième saut change de direction en plein vol.'],
  ['Raja','#ff699b','Siphon','Chaque élimination lui rend 35 % de pression.']
];

const templates=new Map();
export function headgear(id){
  if(!templates.has(id))templates.set(id,buildGear(id));
  return templates.get(id).clone();
}
function buildGear(id){
  const g=new T.Group();
  const mat=(color,metalness=.3)=>new T.MeshStandardMaterial({color,metalness,roughness:.27});
  const dark=mat(0x10213e),gold=mat(0xffbd47,.6),white=mat(0xfff3da),accent=mat(['#09ecff','#04fd99','#fff1ac','#41dcff','#ff1164'][id]);
  accent.emissive.copy(accent.color);accent.emissiveIntensity=.32;
  const add=(geo,m,x,y,z)=>{const a=new T.Mesh(geo,m);a.position.set(x,y,z);g.add(a);return a;};
  const bead=(m,x,y,z,r)=>add(new T.SphereGeometry(r,14,10),m,x,y,z);
  const band=(m,r,y,w)=>add(new T.TorusGeometry(r,w,8,36),m,0,y,.045).rotation.x=Math.PI/2;
  const bar=(m,x,y,z,w,h,d)=>add(new T.BoxGeometry(w,h,d),m,x,y,z);

  // Facial details follow the head deformation and share the accessory batches.
  const pink=mat(0xff7897),mouth=mat(0x430c24),blue=mat(0x0b80ba);
  for(const s of [-1,1]){
    const brow=bead(dark,s*.165,.092,-.493,.036);
    brow.scale.set(4.35,.85,.86);
    brow.rotation.set(0,s*.22,s*.58,'YXZ');
    for(let i=0;i<3;i++)bead(mouth,s*(.272+i*.024),-.124+i*.018,-.326+i*.02,.009+i*.002);
  }
  const grin=new T.Shape();
  grin.moveTo(-.119,.043);
  grin.quadraticCurveTo(0,.01,.119,.043);
  grin.bezierCurveTo(.089,-.10,-.074,-.105,-.119,.043);
  const smile=add(new T.ExtrudeGeometry(grin,{depth:.014,bevelThickness:.006,bevelSize:.006,bevelSegments:2,curveSegments:12}),mouth,0,-.17,-.483);
  smile.rotation.z=[.13,-.1,0,.07,-.19][id];
  bead(pink,0,-.213,-.49,.051).scale.set(1,.38,.12);
  if(id===2)bead(white,0,-.165,-.495,.092).scale.set(1,.39,.09);
  else bead(white,0,-.151,-.495,.077).scale.set(1,.13,.09);
  if(id===0){
    add(new T.CylinderGeometry(.405,.442,.09,36,1,true),dark,0,.172,.037);
    add(new T.TorusGeometry(.489,.023,8,36,Math.PI),accent,0,.062,.025);
    for(const s of [-1,1]){
      const tail=bead(dark,.44,.27+s*.092,.242,.062);
      tail.scale.set(3.35,1,.54);tail.rotation.z=.42+s*.42;
    }
    add(new T.TorusGeometry(.44,.043,8,32,Math.PI),dark,0,.065,.03);
    for(const s of [-1,1]){
      for(const [x,r,m] of [[.421,.169,dark],[.474,.136,accent],[.515,.088,dark],[.545,.05,accent]])
        add(new T.CylinderGeometry(r,r,.055,20),m,s*x,.065,.02).rotation.z=Math.PI/2;
      bar(accent,s*.402,.245,.11,.056,.29,.085).rotation.x=.64;
    }
  }else if(id===1){
    
    band(white,.38,.237,.035);
    for(let i=-4;i<=4;i++){
      const lobe=bead(white,i*.058,.374-.006*i*i,-.277,.081);
      lobe.scale.set(.84,2.38,.69);lobe.rotation.z=-i*.19;
      bead(white,i*.084,.213,-.36+i*i*.009,.036);
    }
    for(const s of [-1,1]) for(let i=0;i<3;i++){
      const fin=bead(pink,s*.414,.166+i*.059,.012,.075);
      fin.scale.set(1.95,.68,.74);fin.rotation.z=s*(.2+i*.34);
    }
    for(let i=0;i<5;i++){
      const a=i*1.257;
      bead(accent,.108*Math.cos(a),.475,.05+.108*Math.sin(a),.094);
    }
    bead(white,0,.563,.05,.083);
    bead(white,0,.322,-.371,.118).scale.z=.3;
    bar(accent,0,.322,-.413,.13,.043,.018);
    bar(accent,0,.322,-.413,.043,.13,.018);
  }else if(id===2){
    add(new T.SphereGeometry(.473,24,12,0,Math.PI*2,0,1.26),gold,0,.083,.05);
    band(dark,.44,.226,.041);
    for(const s of [-1,1]){
      
      for(const [x,r,m] of [[.421,.17,gold],[.49,.129,dark],[.52,.083,gold]])
        add(new T.CylinderGeometry(r,r,.07,20),m,s*x,.065,.03).rotation.z=Math.PI/2;
      for(let i=0;i<5;i++)bead(white,s*.456*Math.sin(i*.32),.233,.05-.456*Math.cos(i*.32),.019);
      if(s===1)band(dark,.425,-.265,.042);
      bar(dark,.426*s,.048,.03,.067,.265,.26);
    }
    bead(gold,0,.359,-.36,.116);
    bead(accent,0,.359,-.409,.09);
  }else if(id===3){
    for(const s of [-1,1]) for(let i=0;i<3;i++){
      const f=bead(i===1?white:accent,s*(.42+.043*i),.18+.093*i,.09,.1);
      f.scale.set(.73,1.65,.45);f.rotation.z=-s*.73;
    }
    
    for(const s of [-1,1]){
      bead(gold,s*.43,.08,.04,.113);
      bead(accent,s*.484,.08,.04,.078);
      bead(blue,s*.138,.31,-.302,.122).scale.z=.54;
      add(new T.TorusGeometry(.118,.02,8,24),gold,s*.138,.31,-.34);
    }
    band(gold,.27,.68,.028);
    band(white,.215,.68,.012);
  }else{
    
    add(new T.CylinderGeometry(.375,.345,.128,32),dark,0,.384,.045);
    band(gold,.37,.45,.019);
    band(gold,.34,.335,.034);
    for(let i=0;i<7;i++){
      const a=i*2*Math.PI/7,x=.32*Math.sin(a),z=.045-.32*Math.cos(a);
      add(new T.ConeGeometry(.108,.204,5),gold,x,.453,z);
      bead(accent,x,.56,z,.039);
    }
    
    add(new T.OctahedronGeometry(.111),gold,0,.449,-.345).scale.y=1.38;
    add(new T.OctahedronGeometry(.091),accent,0,.449,-.377).scale.y=1.38;
  }

  // Three indexed draws per hero, shared across matches and team members.
  for(const materials of [[dark,mouth],[white,blue,pink,gold],[accent]]){
    const parts=g.children.filter(p=>materials.includes(p.material));
    if(!parts.length)continue;
    const geometries=parts.map(p=>{
      p.updateMatrix();
      const geo=p.geometry.applyMatrix4(p.matrix);
      const colors=new Float32Array(geo.attributes.position.count*3);
      for(let i=0;i<colors.length;i+=3)p.material.color.toArray(colors,i);
      geo.setAttribute('color',new T.BufferAttribute(colors,3));
      return geo.index?geo:geo.setIndex(Array.from({length:colors.length/3},(_,i)=>i));
    });
    const m=materials[0]===accent?new T.MeshBasicMaterial({vertexColors:true}):
      new T.MeshStandardMaterial({vertexColors:true,roughness:.27,metalness:materials[0]===white?.32:.06});
    g.remove(...parts);
    g.add(new T.Mesh(mergeGeometries(geometries),m));
    geometries.forEach(geo=>geo.dispose());
  }
  return g;
}

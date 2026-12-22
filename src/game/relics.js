import * as T from 'three';
const V=T.Vector3,pi=Math.PI;
function mat(name,color,metalness=.35,roughness=.28,glow=0){
 const m=new T.MeshStandardMaterial({color,roughness,metalness,emissive:color,emissiveIntensity:glow});
 m.name=name; return m;
}
const brass=mat('Or brossé',0xffb661,.68),shell=mat('Ivoire',0xffedd5,.28),carbon=mat('Graphite',0x222235,.45),
 black=mat('Obsidienne',0x09081b,.06),cyan=mat('Plasma',0x26eaff,.08,.19,1.15),violet=mat('Améthyste',0x732ce0,.34),
 pink=mat('Bioluminescence',0xff58ed,.08,.2,.9),fire=mat('Couronne',0xff5211,.15,.25,1.25),amber=mat('Soleil',0xffb520,.15,.2,1.1),
 jade=mat('Jade',0x00a685,.46),dark=mat('Malachite',0x06565a,.44);
let root;
function group(name,x=0,y=0,z=0){
 const g=new T.Group();g.name=name;g.position.set(x,y,z);root.add(g);return g;
}
function mesh(g,name,geo,m,x=0,y=0,z=0){
 const o=new T.Mesh(geo,m);o.name=name;o.position.set(x,y,z);g.add(o);return o;
}
function orb(g,name,m,x,y,z,r,sy=1,sz=1){
 const o=mesh(g,name,new T.SphereGeometry(r,20,12),m,x,y,z);
 o.scale.set(1,sy,sz);return o;
}
function ring(g,name,m,x,y,z,r,t,rx=0,ry=0){
 const o=mesh(g,name,new T.TorusGeometry(r,t,8,36),m,x,y,z);o.rotation.set(rx,ry,0);return o;
}
function cord(g,name,m,pts,r){
 const path=new T.CatmullRomCurve3(pts.map(a=>new V(...a)));
 return mesh(g,name,new T.TubeGeometry(path,24,r,8),m);
}
function profile(g,name,m,points,depth,z=0){
 const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
 const geo=new T.ExtrudeGeometry(shape,{depth,bevelSegments:2,bevelThickness:.004,bevelSize:.004});
 return mesh(g,name,geo,m,0,0,z-depth/2);
}
function rod(g,name,m,a,b,r1,r2){
 const v=new V(...a),d=new V(...b).sub(v);
 const o=mesh(g,name,new T.CylinderGeometry(r2,r1,d.length(),20),m);
 o.position.copy(v).addScaledVector(d,.5);o.quaternion.setFromUnitVectors(new V(0,1,0),d.normalize());return o;
}
function base(name,finish){
 root=new T.Group();root.name=name;
 const g=group('Poignée');
 rod(g,'Paume',carbon,[0,0,0],[.058,-.19,0],.047,.042);
 for(let i=0;i<6;i++)ring(g,'Rainure',i===5?brass:black,.01+i*.009,-.037-i*.029,0,.044,.005,pi/2).rotation.z=.28;
 cord(g,'Arceau',brass,[[0,-.085,0],[-.07,-.09,0],[-.099,-.03,0]],.009);
 profile(g,'Carénage',finish,[[.048,.02],[.025,.057],[-.23,.083],[-.205,-.056],[-.01,-.025]],.082);
 rod(g,'Coupleur',carbon,[-.17,0,0],[-.275,0,0],.076,.105);
 for(let i=0;i<3;i++)ring(g,'Bague',i===1?finish:brass,-.19-i*.037,0,0,.081+i*.01,.01,0,pi/2);
 for(const side of [-1,1]){
  const z=.045*side;
  profile(g,'Insert',carbon,[[.012,.02],[-.032,.04],[-.16,.055],[-.16,-.024],[-.064,.003]],.006,z);
  for(let i=0;i<3;i++)rod(g,'Évent',brass,[-.085-i*.023,.01,z*1.2],[-.073-i*.023,.034,z*1.2],.004,.004);
 }
}

function make7(){
base('01-Resonance',shell);
for(const s of [-1,1]){
 const arm=group(s>0?'Diapason haut':'Diapason bas');
 const p=[[-.232,.057],[-.337,.131],[-.44,.162],[-.735,.111],[-.85,.073],[-.439,.076],[-.345,.103],[-.255,.033]];
 profile(arm,'Lame',shell,p.map(([x,y])=>[x,y*s]),.066);
 for(const z of [-.038,.038]){
  cord(arm,'Nervure',brass,p.slice(0,5).map(([x,y])=>[x,s*y,z]),.005);
  cord(arm,'Filet turquoise',cyan,[[-.70,.094*s,z],[-.59,.102*s,z],[-.544,.126*s,z]],.002);
  for(let i=0;i<3;i++)orb(arm,'Rivet',brass,-.327-i*.022,(.116+i*.008)*s,z,.005);
  profile(arm,'Prisme',brass,[[-.38,.118*s],[-.449,.15*s],[-.63,.118*s],[-.448,.135*s]],.005,z);
 }
 rod(arm,'Électrode',brass,[-.542,.1*s,0],[-.542,.066*s,0],.033,.02);
}
const gem=group('Résonateur',-.542);
mesh(gem,'Cristal',new T.OctahedronGeometry(.053),cyan);
ring(gem,'Orbite',cyan,0,0,0,.1,.002,pi/2);
ring(gem,'Champ',brass,0,0,0,.135,.002,pi/2);

}

function make8(){

base('02-Meduse',violet);
const bell=group('Ombrelle',-.44);
const glass=mat('Gel translucide',0xae61ff,.15,.18,.26);
glass.transparent=true;glass.opacity=.65;glass.doubleSided=true;glass.side=T.DoubleSide;
orb(bell,'Manteau',glass,0,0,0,.158,1.33,1.33);
orb(bell,'Cœur',pink,0,0,0,.085,1.43,1.43);
ring(bell,'Diadème',brass,0,0,0,.208,.011,0,pi/2);
for(let i=0;i<10;i++){
 const a=i*pi/5,y=Math.sin(a),z=Math.cos(a);
 cord(bell,'Côte',i%2?pink:violet,[[.15,.06*y,.06*z],[.05,.2*y,.2*z],[-.06,.2*y,.2*z],[-.115,.15*y,.15*z]],.008);
 orb(bell,'Perle',brass,0,.21*y,.21*z,.024);
 orb(bell,'Lueur',pink,0,.225*y,.225*z,.015);
}
for(let i=0;i<4;i++){
 const y=(i-1.5)*.084,z=(i%2?1:-1)*.056;
 const t=group('Filament '+(i+1),-.53,y,z);
 const pts=[[0,0,0],[-.08,y*.16,-z*.24],[-.19,-.043,z*.5],[-.32,.031,-z*.41],[-.406,.01,0]];
 cord(t,'Gaine',glass,pts,.013);cord(t,'Fibre',pink,pts,.006);
 orb(t,'Bouton',pink,-.406,.01,0,.015);
}

}

function make9(){

base('03-Eclipse',carbon);
for(const s of [-1,1]){
 const arc=group(s===1?'Croissant nord':'Croissant sud');
 const p=[[-.238,0],[-.284,.155],[-.366,.249],[-.324,.291],[-.46,.268],[-.594,.2],[-.693,.092],[-.539,.169],[-.413,.179],[-.337,.117],[-.307,0]];
 profile(arc,'Arc',carbon,p.map(([x,y])=>[x,y*s]),.056);
 for(const z of [-.034,.034]){
  profile(arc,'Couronne solaire',fire,[[-.397,.248],[-.482,.24],[-.604,.179],[-.68,.104],[-.536,.186],[-.446,.195]].map(([x,y])=>[x,y*s]),.006,z);
  cord(arc,'Fil incandescent',amber,[[-.418,.225*s,z],[-.5,.216*s,z],[-.60,.172*s,z],[-.65,.134*s,z]],.003);
  for(let i=0;i<3;i++)orb(arc,'Rivet',brass,-.31-i*.012,(.125+i*.019)*s,z,.005);
  cord(arc,'Liseré',brass,p.slice(3,7).map(([x,y])=>[x,y*s,z]),.005);
 }
 rod(arc,'Axe',brass,[-.493,.19*s,0],[-.493,.099*s,0],.01,.006);
 ring(arc,'Suspension',fire,-.493,.099*s,0,.044,.004,pi/2);
}
const core=group('Singularité',-.493);
orb(core,'Ombre',black,0,0,0,.06);
ring(core,'Horizon',fire,0,0,0,.064,.006);
for(let i=0;i<3;i++)ring(core,'Disque',i===1?amber:fire,0,0,0,.091+i*.026,.002,1.38,.12).rotation.order='YXZ';

}

function make10(){

base('04-Naja',dark);
for(let i=0;i<5;i++){
 const x=-.275-i*.063,y=.043*i-.006*i*i,r=.079+.009*i;
 const g=group('Vertèbre '+(i+1),x,y);
 rod(g,'Écaille',i%2?dark:jade,[.041,0,0],[-.056,0,0],r,r*.83);
 ring(g,'Joint',brass,.036,0,0,r,.005,0,pi/2);
 profile(g,'Crête',jade,[[-.047,r*.8],[.007,r*1.38],[.053,r*1.51],[.027,r*.78]],.02);
}
const head=group('Crâne');
profile(head,'Front',dark,[[-.48,.117],[-.599,.188],[-.77,.16],[-.83,.111],[-.81,.069],[-.676,.092],[-.552,.001]],.14);
profile(head,'Mandibule',jade,[[-.535,.06],[-.552,-.06],[-.81,-.15],[-.84,-.093],[-.62,-.064]],.105);
for(const s of [-1,1]){
 const z=.078*s;
 cord(head,'Sourcil',brass,[[-.806,.116,z],[-.71,.14,z],[-.638,.12,z],[-.551,.145,z]],.006);
 orb(head,'Œil',cyan,-.692,.121,z,.024,.52,.52);
 for(let i=0;i<3;i++){
  const x=-.795+i*.059;
  rod(head,'Croc',shell,[x,.092,.053*s],[x-.014,.002+i*.019,.053*s],.016,.001);
  rod(head,'Dent',shell,[x,-.099+i*.009,.036*s],[x-.007,-.048+i*.007,.036*s],.011,.001);
 }
}
orb(group('Venin',-.697,-.006,0),'Sphère',amber,0,0,0,.049);

}
export function relic(id){
  [make7,make8,make9,make10][id-7]();
  const g=new T.Group();
  const tip=new T.Object3D();
  const animated=[];
  const lengths=[.85,.94,.69,.83];
  const size=id===9?.81:id===8?.87:1;
  tip.position.set(0,0,-lengths[id-7]*size);
  g.add(tip);
  // Recessed rear power cell, visible when aiming down the arena.
  const housing=root.children[0], light=[cyan,pink,fire,amber][id-7];
  rod(housing,'Culasse',carbon,[.026,.028,0],[.062,.028,0],.053,.046);
  ring(housing,'Joint',brass,.062,.028,0,.041,.006,0,pi/2);
  ring(housing,'Témoin',light,.064,.028,0,.03,.004,0,pi/2);
  for(let i=-1;i<=1;i++)rod(housing,'Charge',light,[.065,.016,i*.011],[.065,.04,i*.011],.003,.003);
  // Fine gold seams and rim light on both sides of the enamel.
  for(const s of [-1,1]){
    const handle=root.children[0];
    cord(handle,'Filigrane',brass,[[.02,.024,.052*s],[-.045,.049,.052*s],[-.158,.065,.052*s]],.003);
    orb(handle,'Rivet',brass,.012,.012,.049*s,.01);
    if(id===7){
      for(const y of [-1,1]){
        const arm=root.children[y===1?1:2];
        cord(arm,'Biseau',brass,[[-.32,y*.087,.039*s],[-.45,y*.081,.039*s],[-.71,y*.078,.039*s]],.004);
        cord(arm,'Flux',cyan,[[-.27,y*.067,.04*s],[-.34,y*.108,.04*s],[-.42,y*.122,.04*s]],.003);
      }
    }
    if(id===9){
      const arc=root.children[s===1?1:2];
      for(const z of [-.038,.038]){
        cord(arc,'Courbe',brass,[[-.28,0,z],[-.304,s*.117,z],[-.385,s*.185,z],[-.48,s*.188,z]],.006);
        cord(arc,'Lave',amber,[[-.431,s*.221,z],[-.524,s*.209,z],[-.65,s*.13,z]],.004);
      }
    }
    if(id===10){
      const skull=root.getObjectByName('Crâne');
      cord(skull,'Crête',brass,[[-.82,.095,s*.078],[-.75,.16,s*.078],[-.59,.188,s*.078],[-.49,.104,s*.078]],.006);
      cord(skull,'Mâchoire',brass,[[-.818,-.104,s*.06],[-.68,-.103,s*.06],[-.57,-.056,s*.06]],.006);
    }
  }
  root.rotation.y=-pi/2;
  root.scale.setScalar(size);
  root.updateMatrixWorld(true);
  for(const node of [...root.children]){
    if(/Résonateur|Filament|Singularité|Venin|Ombrelle/.test(node.name)){
      g.attach(node); animated.push(node);
    }else{
      for(const child of [...node.children])g.attach(child);
    }
  }
  const ink=new T.Mesh(new T.SphereGeometry(.012,8,6),[cyan,pink,fire,amber][id-7]);
  ink.position.set(0,.035,.04);
  g.add(ink);
  const animate=(dt,time,charge=0,kick=0)=>{
    for(const [i,n] of animated.entries()){
      if(n.name.startsWith('Filament'))n.quaternion.setFromEuler(new T.Euler(.13*Math.sin(time*5+i)+kick*.14,-pi/2,0));
      else if(n.name==='Ombrelle')n.scale.setScalar(size*(1+.035*Math.sin(time*4)+.09*kick));
      else{
        if(n.name==='Singularité')n.rotation.x=.25*Math.sin(time*2);else n.rotation.y+=dt*(1.9+charge*6);
        n.scale.setScalar(size*(1+charge*.35+.05*Math.sin(time*6)+kick*.15));
      }
    }
  };
  // Secours si le modèle Blender manque : mêmes repères que fleet.marine().
  const hold=(name,z,tilt)=>{const o=new T.Object3D();o.name=name;o.position.set(0,-.09,z);o.rotation.x=tilt;g.add(o);return o};
  g.userData={ink,muzzle:tip,muzzles:[tip],gripRear:hold('gripRear',.025,-.27),gripFront:hold('gripFront',-.24,0),setPressure(){},animate,inkMats:[],grips:[{pos:new V(0,-.09,.025),axis:new V(0,1,-.28).normalize()}]};
  return g;
}

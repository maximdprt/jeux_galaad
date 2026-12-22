// Assemble une arène avec le kit : structure jouable, couverts, enceinte et décor hors d'atteinte.
// Module pur : qa/arenes.test.mjs le charge sous Node pour vérifier accès et lignes de vue.
import * as T from 'three';
import {Kit,MAT,SLAB} from './kit.js';
import {Volumes} from './volumes.js';
import {HALF_X,HALF_Z,LANES} from './plans.js';

// `navy` est le liseré du style (or, acier vert, violet), `panel` ses panneaux, `rail` ses mains courantes.
const PALETTES={
  quai:{cream:0xddc5a6,deck:0xa9a5a4,under:0xd2bda0,navy:0xf0a22e,navyDark:0x1f7f90,wood:0xd9c3a0,woodKind:MAT.UNI,steel:0xf0a22e,warm:0xffdf9e,accent:0x3ff0f4,
    panel:0x1c8f9d,panelKind:MAT.ECAILLE,rail:0xffb524,railKind:MAT.LISERE,railBars:true,gem:true,tread:0x3a94a4,treadKind:MAT.UNI,treadLine:0x2c7c8d,treadStep:3,
    coral:[0xff7350,0x1cb3b4],cargo:[0xe6d0b4,0x1c8f9d,0xf0a22e,0xe6d0b4],reef:[0xff6a4d,0xa45af0,0x7cc63a,0xff8fb0],rock:0x6f7a88,rockDark:0x4d5868},
  docks:{cream:0xd4b29c,deck:0xb89d92,under:0xc9a894,navy:0x2f7263,navyDark:0x24463f,wood:0x9c7b70,woodKind:MAT.TOLE,steel:0xf2ab25,warm:0xffb870,accent:0xff9d5c,
    panel:0x35796a,panelKind:MAT.UNI,rail:0xf2a71e,railKind:MAT.UNI,railBars:true,gem:false,tread:0x9a807b,treadKind:MAT.TOLE,treadLine:0x7e6662,treadStep:3,
    coral:[0xff6a35,0xff8f4a],cargo:[0x2f7263,0x3c8573,0x2b6659,0xd98a3a],net:0x3c8573,reef:[0xff6a2a,0xff8a4a,0x9b58d8,0xff6f8f],rock:0x7d6b70,rockDark:0x574a55},
  prisme:{cream:0xa796c0,deck:0x8272b0,under:0x8d74b4,navy:0x8a3fc4,navyDark:0x33237e,wood:0x6a4aa0,woodKind:MAT.UNI,steel:0xc98f66,warm:0xffd2a0,accent:0xd977ff,
    panel:0x44308c,panelKind:MAT.UNI,rail:0xd09a74,railKind:MAT.LISERE,railBars:false,gem:false,tread:0x8a7cc0,treadKind:MAT.UNI,treadLine:0x7567ad,treadStep:4,
    coral:[0xd05cff,0x38d8ee],cargo:[0x5a3fae,0x3f7fc8,0x8a5ce0,0xbdb2d6],reef:[0xe05cd8,0x38c8ee,0x9a5cff,0xff7ac8],rock:0x5a4f8a,rockDark:0x3d3468}
};
export const TRIM={quai:{metal:.22,rough:.3},docks:{metal:.1,rough:.52},prisme:{metal:.12,rough:.36}};
const COMMON={glass:0xa9ecf2,water:0x24c4d8,soil:0x4d4a52,coralNiche:0x8a7a86,pink:0xff6f91,violet:0xa566f0,yellow:0xffc93a,leaf:0x2f9a55,leafLight:0x7ccf4a,bark:0xa97b4e};

export function buildArchitecture(map){
  const volumes=new Volumes(HALF_X,HALF_Z),palette={...COMMON,...PALETTES[map.style]};
  const kit=new Kit(volumes,palette,map.music*17,map.style);
  const near=y=>(x,z)=>map.decks.filter(([a,b,w,d,h,yaw=0])=>{
    const dx=x-a,dz=z-b,c=Math.cos(yaw),s=Math.sin(yaw);
    return h===y&&Math.abs(dx*c-dz*s)<w/2&&Math.abs(dx*s+dz*c)<d/2;
  }).length>0||map.ramps.some(([x0,z0,x1,z1,w,y0,y1])=>[[x0,z0,y0],[x1,z1,y1]].some(([a,b,h])=>h===y&&Math.hypot(x-a,z-b)<w/2+.3));
  for(const [x,z,w,d,y,yaw=0] of map.decks)kit.deck(x,z,w,d,y,yaw,near(y));
  for(const r of map.ramps)kit.ramp(...r);
  for(const t of map.towers)kit.tower(...t);
  let variant=0;
  for(const [x,z,w,d,h,type,tone,y=0] of [...map.blocks,...map.upper]){
    if(type==='corail')kit.coral(x,z,w,d,h,tone,variant++,y);
    else if(type==='conteneur')kit.container(x,z,w,d,h,palette.cargo[tone],y);
    else if(type==='bac')kit.planter(x,z,w,d,h,y);
    else if(type==='aile')kit.wing(x,z,w,d,h);
    else kit.tank(x,z,w,d,h);
  }
  for(const [x,z,w,d] of map.planters)kit.planter(x,z,w,d,.8);
  for(const [x,z,h] of map.palms){kit.lamp(x,z,h-.7,.7);volumes.addRound(x,z,.22,h);}
  for(const [x,z] of map.cranes)crane(kit,x,z,Math.sign(x));
  kit.rails();
  pillars(kit,map);
  floorTrim(kit,map);
  enclosure(kit,map);
  return {volumes,kit,palette};
}

// Piliers sous les dalles, écartés de tout ce qui se joue au sol.
function pillars(kit,map){
  const placed=[];
  for(const [x,z,w,d,y,yaw=0] of map.decks){
    const long=d>=w,L=Math.max(w,d),S=Math.min(w,d),n=Math.max(1,Math.round((L-3)/9)),c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<=n;i++)for(const e of [-1,1]){
      const t=(i/n-.5)*(L-2.6),o=e*(S/2-1.05),u=long?o:t,v=long?t:o;
      const h=y-SLAB,spot=[x+u*c+v*s,z-u*s+v*c],twin=[-spot[0],-spot[1]];
      if(![spot,twin].every(([px,pz])=>clearFor(px,pz,y)))continue;
      // Un pilier et son image par demi-tour vont toujours ensemble : équité des couverts.
      for(const [px,pz] of Math.hypot(spot[0],spot[1])<.01?[spot]:[spot,twin]){placed.push([px,pz]);kit.pillar(px,pz,h,y>6?.68:.55);}
    }
  }
  function clearFor(px,pz,y){
    if(Math.hypot(px,pz)<7.4||Math.abs(px)>46.5)return false;
    if(placed.some(([a,b])=>Math.hypot(a-px,b-pz)<4.6))return false;
    if(kit.walkways.some(k=>{
      const dx=px-k.x,dz=pz-k.z;
      return Math.min(k.y0,k.y1)<y-.6&&Math.abs(dx*k.c-dz*k.s)<k.hw+1&&Math.abs(dx*k.s+dz*k.c)<k.hd+1;
    }))return false;
    if(map.blocks.some(([a,b,bw,bd])=>Math.abs(a-px)<bw/2+1.5&&Math.abs(b-pz)<bd/2+1.5))return false;
    if(map.towers.some(([a,b,r])=>Math.hypot(a-px,b-pz)<r+1.7))return false;
    if(map.pads.some(a=>Math.hypot(a.x-px,a.z-pz)<3.4)||map.springs.some(a=>Math.hypot(a[0]-px,a[1]-pz)<3))return false;
    const az=Math.abs(pz);
    if(Math.abs(px)<4&&az>18&&az<32)return false;             // couloir de saut central
    if(Math.abs(px)<18&&az>39&&az<46.3)return false;          // apparitions et stand de tir
    return true;
  }
}

// Margelle crème en léger relief autour des vitrages (la bande antidérapante est peinte par le sol).
function floorTrim(kit,map){
  const W=2*HALF_X,H=2*HALF_Z,wet=new Uint8Array(W*H),c=kit.c;
  const cell=(i,j)=>i>=0&&j>=0&&i<W&&j<H&&wet[j*W+i];
  for(const {x,z,w,d} of map.glassAreas)
    for(let j=Math.round(z-d/2+HALF_Z);j<z+d/2+HALF_Z;j++)for(let i=Math.round(x-w/2+HALF_X);i<x+w/2+HALF_X;i++)if(i>=0&&j>=0&&i<W&&j<H)wet[j*W+i]=1;
  // Aux angles sortants le bord horizontal déborde pour fermer le coin ; aux angles rentrants il s'arrête.
  const edge=(from,to,line,horizontal,side)=>{
    const outside=side<0?line-1:line;
    const inner=k=>horizontal?cell(k,outside):cell(outside,k);
    const corners=[inner(from-1),inner(to)];
    const place=(a,b,offset,width,y,h,tint)=>{
      const mid=(a+b)/2,across=line+side*offset;
      if(b-a<.05)return;
      kit.plate((horizontal?mid:across)-HALF_X,y,(horizontal?across:mid)-HALF_Z,horizontal?b-a:width,h,horizontal?width:b-a,tint);
    };
    const strip=(offset,width,y,tint)=>{
      const grow=horizontal?offset+width/2:0;
      place(from-(corners[0]?0:grow),to+(corners[1]?0:grow),offset,width,y,.06,tint);
    };
    strip(.04,.5,-.005,c.cream);
  };
  for(let j=0;j<=H;j++)for(const side of [-1,1]){
    let from=-1;
    for(let i=0;i<=W;i++){
      const on=i<W&&(side<0?cell(i,j)&&!cell(i,j-1):cell(i,j-1)&&!cell(i,j));
      if(on&&from<0)from=i;
      if(!on&&from>=0){edge(from,i,j,true,side);from=-1;}
    }
  }
  for(let i=0;i<=W;i++)for(const side of [-1,1]){
    let from=-1;
    for(let j=0;j<=H;j++){
      const on=j<H&&(side<0?cell(i,j)&&!cell(i-1,j):cell(i-1,j)&&!cell(i,j));
      if(on&&from<0)from=j;
      if(!on&&from>=0){edge(from,j,i,false,side);from=-1;}
    }
  }
  // Dalle porteuse hors du vitrage : son chant se voit à travers le verre.
  const seen=new Uint8Array(W*H);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    if(wet[j*W+i]||seen[j*W+i])continue;
    let w=1;while(i+w<W&&!wet[j*W+i+w]&&!seen[j*W+i+w])w++;
    let h=1;
    grow:while(j+h<H){for(let k=0;k<w;k++)if(wet[(j+h)*W+i+k]||seen[(j+h)*W+i+k])break grow;h++;}
    for(let b=0;b<h;b++)for(let a=0;a<w;a++)seen[(j+b)*W+i+a]=1;
    kit.plate(i+w/2-HALF_X,-.68,j+h/2-HALF_Z,w,1.2,h,c.deck,MAT.DALLE);
  }
}

function crane(kit,x,z,s){
  const c=kit.c,o=c.rail,top=16.5;
  for(const a of [-1,1])for(const b of [-1,1]){
    const lx=x+a*4.5,lz=z+b*11.5;
    kit.box(lx,(8+top)/2,lz,.8,top-8,.8,o,MAT.UNI,{c:.12});
    kit.box(lx,9.2,lz,.88,.5,.88,c.navy,MAT.LISERE,{c:.1});
    kit.volumes.add({x:lx,z:lz,w:.8,d:.8,top:top,bottom:7.9,role:'grue'});
  }
  for(const b of [-1,1])kit.box(x,top,z+b*11.5,10.4,.9,1,o,MAT.UNI,{c:.14});
  for(const a of [-1,1])kit.box(x+a*4.5,top+.6,z,.9,.8,24,c.cream,MAT.UNI,{c:.14});
  // Flèche vers le centre, contrepoids et cabine vitrée.
  kit.box(x-s*13,top+1.7,z,46,1.1,1.5,o,MAT.UNI,{c:.18});
  kit.box(x-s*13,top+1.1,z,44,.14,.5,c.warm,MAT.LUEUR,{c:.02});
  for(let i=0;i<11;i++)kit.box(x+s*8-s*i*4.2,top+1.7,z,.24,1.2,1.6,c.navy,MAT.LISERE,{c:.05});
  kit.box(x+s*8.4,top+1.2,z,3.4,2.4,2.6,c.navy,MAT.LISERE,{c:.3});
  kit.box(x-s*2,top+3.6,z,2.6,2.8,2.6,c.cream,MAT.UNI,{c:.4});
  kit.box(x-s*3.35,top+3.8,z,.12,1.5,2,c.accent,MAT.LUEUR);
  const hook=x-s*26;
  for(const k of [-.6,.6])kit.box(hook+k,top-1.2,z,.07,5,.07,c.navyDark);
  kit.box(hook,top-3.9,z,2.4,.4,.7,c.yellow,MAT.UNI,{c:.1});
  kit.box(hook,top-5.4,z,2.6,1.7,1.8,c.navy,MAT.LISERE,{c:.12});
  for(let i=0;i<5;i++)kit.box(hook+(i-2)*.52,top-5.4,z,.08,1.76,1.88,c.rail,MAT.UNI,{c:.02});
}

// Enceinte : parapet, baies vitrées, montants, puis façades d'hôtel hors d'atteinte.
function enclosure(kit,map){
  const c=kit.c,H=9.5;
  for(const s of [-1,1])for(const side of [true,false]){
    const x=side?s*(HALF_X+.5):0,z=side?0:s*(HALF_Z+.5),L=side?2*HALF_Z:2*HALF_X+2;
    kit.volumes.add({x,z,w:side?1:L,d:side?L:1,top:24,role:'enceinte'});
    const lay=(y,h,t,tint,kind)=>kit.box(x,y,z,side?t:L,h,side?L:t,tint,kind,{c:.08});
    lay(.55,1.1,1,c.cream,MAT.BETON);lay(1.16,.16,1.08,c.navy,MAT.LISERE);lay(H,.42,1,c.cream,MAT.BETON);lay(H-.26,.1,.5,c.warm,MAT.LUEUR);
    const n=Math.round(L/9.7);
    for(let i=0;i<=n;i++){
      const t=-L/2+.5+i*(L-1)/n,a=side?x:t,b=side?t:z;
      const base=new T.Vector3(a,0,b),out=new T.Vector3(side?s:0,0,side?0:s),pts=[0,.25,.5,.75,1].map(k=>base.clone().addScaledVector(out,.25+1.7*k*k).setY(k*(H+2.6)));
      kit.sweep(pts,side?new T.Vector3(0,0,1):new T.Vector3(1,0,0),.85,.85,c.cream,MAT.BETON,k=>1.15-.6*k);
    }
    const p=side?[new T.Vector3(x-s*.5,1.2,-L/2),new T.Vector3(x-s*.5,1.2,L/2)]:[new T.Vector3(-L/2,1.2,z-s*.5),new T.Vector3(L/2,1.2,z-s*.5)];
    kit.glassPane(p[0],p[1],H-1.4);
  }
  dome(kit,map);
  for(const s of [-1,1]){gate(kit,s);centrepieceMarks(kit,s);}
}
// Verrière : arceaux transversaux, pannes longitudinales et pignons rayonnants. Hors d'atteinte.
const CROWN=27,SHOULDER=9.7;
const domeY=u=>SHOULDER+(CROWN-SHOULDER)*Math.pow(Math.max(0,1-Math.pow(Math.abs(u),2.5)),.62);
function dome(kit,map){
  const c=kit.c,X=HALF_X+2.2,Z=HALF_Z+2.2,end=Z-17,tone=map.style==='docks'?c.navy:c.cream,kind=map.style==='docks'?MAT.LISERE:MAT.BETON;
  const beam=(pts,side,w,h)=>{
    kit.sweep(pts,side,w,h,tone,kind);
    kit.sweep(pts.map(p=>p.clone().setY(p.y-h*.52)),side,w*.3,.1,map.style==='quai'?c.navy:c.warm,map.style==='quai'?MAT.LISERE:MAT.LUEUR);
  };
  const ribs=6;
  for(let i=0;i<=ribs;i++){
    const z=-end+2*end*i/ribs,pts=[];
    for(let k=0;k<=22;k++){const u=-1+2*k/22;pts.push(new T.Vector3(u*X,domeY(u),z));}
    beam(pts,new T.Vector3(0,0,1),i%3?1:1.7,i%3?.9:1.4);
  }
  for(const u of [-.86,-.5,0,.5,.86])beam([-1,-.5,0,.5,1].map(k=>new T.Vector3(u*X,domeY(u)+.1,k*end)),new T.Vector3(1,0,0),.7,.6);
  for(const s of [-1,1]){
    const fan=[-.86,-.5,0,.5,.86].map(u=>{
      const pts=[];
      for(let k=0;k<=9;k++){const t=k/9,q=Math.sin(t*Math.PI/2);pts.push(new T.Vector3(u*X*(1+.16*q*(Math.abs(u)<.9?1:0)),SHOULDER+(domeY(u)-SHOULDER)*Math.sqrt(Math.max(0,1-q*q)),s*(end+(Z-end)*q)));}
      beam(pts,new T.Vector3(1,0,0),.8,.7);return pts;
    });
    // Anneau intermédiaire des pignons.
    const ring=fan.map(p=>p[5].clone());ring.unshift(new T.Vector3(-X,SHOULDER,s*(end+(Z-end)*.4)));ring.push(new T.Vector3(X,SHOULDER,s*(end+(Z-end)*.4)));
    kit.sweep(new T.CatmullRomCurve3(ring).getPoints(18),new T.Vector3(0,0,1),.5,.5,tone,kind);
  }
}
// Portique monumental de chaque base, contre la baie du fond.
function gate(kit,s){
  const c=kit.c,z=s*(HALF_Z-1.1),yaw=s>0?Math.PI:0,W=8.6,H=8.4;
  for(const a of [-1,1]){
    const x=a*W;
    kit.box(x,1.1,z,2.6,2.2,1.9,c.cream,MAT.BETON,{c:.2});kit.box(x,2.3,z,2.8,.3,2.1,c.navy,MAT.LISERE,{c:.08});
    if(kit.style==='quai'){
      const tube=new T.CylinderGeometry(.85,.85,3.6,18,1,true),uv=tube.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*5.3);
      kit.put(tube,kit.matrix(x,4.25,z),c.water,MAT.UNI,'aquarium');tube.dispose();
      const cap=new T.SphereGeometry(1,16,6,0,6.2832,0,Math.PI/2);kit.put(cap,kit.matrix(x,6.5,z),c.panel,MAT.ECAILLE);cap.dispose();
      kit.gem(x,7.9,z,.2,c.accent);
    }else if(kit.style==='docks'){
      kit.box(x,4.3,z,1.8,3.8,1.4,c.navy,MAT.LISERE,{c:.18});kit.box(x,4.4,z-s*.72,.5,2,.1,c.warm,MAT.LUEUR,{c:.04});
    }else for(let i=0;i<5;i++)kit.crystal(x+(i-2)*.42,2.3,z+(i%2)*.3,[3,4.6,6.4,4.2,2.6][i],i%2?c.coral[1]:c.accent,.16);
    kit.box(x,6.3,z,2.2,.42,1.7,c.navy,MAT.LISERE,{c:.1});
  }
  const pts=[];for(let k=0;k<=20;k++){const a=Math.PI*k/20;pts.push(new T.Vector3(-Math.cos(a)*W,6.4+Math.sin(a)*(H-5.4),z));}
  kit.sweep(pts,new T.Vector3(0,0,1),1.5,1.1,c.cream,MAT.BETON);
  kit.sweep(pts,new T.Vector3(0,0,1),1.62,.4,c.navy,MAT.LISERE);
  kit.sweep(pts.map(p=>p.clone().setY(p.y-.62)),new T.Vector3(0,0,1),.5,.1,c.warm,MAT.LUEUR);
  kit.gem(0,H+1.7,z-s*.5,.75,c.accent,1.4);
  void yaw;
}
// Bornes lumineuses le long du parapet, entre les montants.
function centrepieceMarks(kit,s){
  const c=kit.c;
  for(let i=0;i<5;i++){
    const z=(i-2)*23+4*s,x=s*(HALF_X-.35);
    kit.box(x,2.1,z,.3,1.5,.7,c.cream,MAT.BETON,{c:.08});kit.box(x-s*.14,2.15,z,.1,.95,.3,c.warm,MAT.LUEUR,{c:.04});
  }
}
export {LANES};

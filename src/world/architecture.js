// Assemble une arène avec le kit : structure jouable, couverts, enceinte et décor hors d'atteinte.
// Module pur : qa/arenes.test.mjs le charge sous Node pour vérifier accès et lignes de vue.
import * as T from 'three';
import {Kit,MAT,SLAB} from './kit.js';
import {Volumes} from './volumes.js';
import {HALF_X,HALF_Z,LANES} from './plans.js';

const PALETTES={
  quai:{cream:0xf3e1c2,deck:0xe4d3b4,under:0xe9d9bd,navy:0x24398a,navyDark:0x18265e,wood:0x9c6238,steel:0xc3ccd6,warm:0xffd79a,accent:0x35e6da,
    coral:[0xff6a24,0x16b6ae],cargo:[0xff7a3a,0x18b2b0,0xf6c343,0xf2e8d5]},
  docks:{cream:0xf5d9b4,deck:0xe6c9a2,under:0xf0cfa6,navy:0x2b3f86,navyDark:0x1b2857,wood:0x9a5a34,steel:0xcfc6c0,warm:0xffc27a,accent:0xff9a62,
    coral:[0xff5b4a,0x18b0ad],cargo:[0xff6b45,0x1aaeb0,0xf5bb3f,0xf0e4d2]},
  prisme:{cream:0xe6def5,deck:0xd3c9ea,under:0xcdbcf0,navy:0x5a3fc0,navyDark:0x33237e,wood:0x7a55b8,steel:0xc9c6ee,warm:0xe9c6ff,accent:0xc79bff,
    coral:[0xe0479c,0x22b8c9],cargo:[0xe0479c,0x22b8c9,0xf3b84a,0xe6def5]}
};
const COMMON={glass:0xa9ecf2,water:0x24c4d8,soil:0x6d543c,coralNiche:0x8a7a86,pink:0xff6f91,violet:0xa566f0,yellow:0xffc93a,leaf:0x2f9a45,leafLight:0x7ccf4a,bark:0xa97b4e};

export function buildArchitecture(map){
  const volumes=new Volumes(HALF_X,HALF_Z),palette={...COMMON,...PALETTES[map.style]};
  const kit=new Kit(volumes,palette,map.music*17);
  const near=y=>(x,z)=>map.decks.filter(([a,b,w,d,h,yaw=0])=>{
    const dx=x-a,dz=z-b,c=Math.cos(yaw),s=Math.sin(yaw);
    return h===y&&Math.abs(dx*c-dz*s)<w/2&&Math.abs(dx*s+dz*c)<d/2;
  }).length>0||map.ramps.some(([x0,z0,x1,z1,w,y0,y1])=>[[x0,z0,y0],[x1,z1,y1]].some(([a,b,h])=>h===y&&Math.hypot(x-a,z-b)<w/2+.3));
  for(const [x,z,w,d,y,yaw=0] of map.decks)kit.deck(x,z,w,d,y,yaw,near(y));
  for(const r of map.ramps)kit.ramp(...r);
  for(const t of map.towers)kit.tower(...t);
  let variant=0;
  for(const [x,z,w,d,h,type,tone,y=0] of [...map.blocks,...map.upper]){
    if(type==='corail')kit.coral(x,z,w,d,h,palette.coral[tone],variant++,y);
    else if(type==='conteneur')kit.container(x,z,w,d,h,palette.cargo[tone],y);
    else if(type==='bac')kit.planter(x,z,w,d,h,y);
    else if(type==='aile')kit.wing(x,z,w,d,h);
    else kit.tank(x,z,w,d,h);
  }
  for(const [x,z,w,d] of map.planters)kit.planter(x,z,w,d,.8);
  for(const [x,z,h] of map.palms){kit.palm(x,z,h,.7);volumes.addRound(x,z,.22,h);}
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

// Bordure du canal : margelle crème puis caillebotis marine, au ras du sol.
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
    strip(.04,.5,-.005,c.cream);strip(.86,1.06,-.012,c.navyDark);
    const a=from+(corners[0]?1.45:.1),b=to-(corners[1]?1.45:.1),n=Math.round((b-a)/.38);
    for(let i=0;i<n;i++){const t=a+(i+.5)*(b-a)/n;place(t-.09,t+.09,.86,.94,.012,.03,c.navy);}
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
  const c=kit.c,o=c.cargo[0],top=16.5;
  for(const a of [-1,1])for(const b of [-1,1]){
    const lx=x+a*4.5,lz=z+b*11.5;
    kit.box(lx,(8+top)/2,lz,.8,top-8,.8,o,MAT.UNI,{c:.12});
    kit.box(lx,9.2,lz,.88,.5,.88,c.navy,MAT.UNI,{c:.1});
    kit.volumes.add({x:lx,z:lz,w:.8,d:.8,top:top,bottom:7.9,role:'grue'});
  }
  for(const b of [-1,1])kit.box(x,top,z+b*11.5,10.4,.9,1,o,MAT.UNI,{c:.14});
  for(const a of [-1,1])kit.box(x+a*4.5,top+.6,z,.9,.8,24,c.cream,MAT.UNI,{c:.14});
  // Flèche vers le centre, contrepoids et cabine vitrée.
  kit.box(x-s*13,top+1.7,z,46,1.1,1.5,o,MAT.UNI,{c:.18});
  kit.box(x-s*13,top+1.1,z,44,.14,.5,c.warm,MAT.LUEUR,{c:.02});
  for(let i=0;i<11;i++)kit.box(x+s*8-s*i*4.2,top+1.7,z,.24,1.2,1.6,c.navy,MAT.UNI,{c:.05});
  kit.box(x+s*8.4,top+1.2,z,3.4,2.4,2.6,c.navy,MAT.UNI,{c:.3});
  kit.box(x-s*2,top+3.6,z,2.6,2.8,2.6,c.cream,MAT.UNI,{c:.4});
  kit.box(x-s*3.35,top+3.8,z,.12,1.5,2,c.accent,MAT.LUEUR);
  const hook=x-s*26;
  for(const k of [-.6,.6])kit.box(hook+k,top-1.2,z,.07,5,.07,c.navyDark);
  kit.box(hook,top-3.9,z,2.4,.4,.7,c.yellow,MAT.UNI,{c:.1});
}

// Enceinte : parapet, baies vitrées, montants, puis façades d'hôtel hors d'atteinte.
function enclosure(kit,map){
  const c=kit.c,H=9.5;
  for(const s of [-1,1])for(const side of [true,false]){
    const x=side?s*(HALF_X+.5):0,z=side?0:s*(HALF_Z+.5),L=side?2*HALF_Z:2*HALF_X+2;
    kit.volumes.add({x,z,w:side?1:L,d:side?L:1,top:24,role:'enceinte'});
    const lay=(y,h,t,tint,kind)=>kit.box(x,y,z,side?t:L,h,side?L:t,tint,kind,{c:.08});
    lay(.55,1.1,1,c.cream,MAT.BETON);lay(1.16,.16,1.08,c.navy,MAT.UNI);lay(H,.42,1,c.cream,MAT.BETON);lay(H-.26,.1,.5,c.warm,MAT.LUEUR);
    const n=Math.round(L/9.7);
    for(let i=0;i<=n;i++){
      const t=-L/2+.5+i*(L-1)/n,a=side?x:t,b=side?t:z;
      const base=new T.Vector3(a,0,b),out=new T.Vector3(side?s:0,0,side?0:s),pts=[0,.25,.5,.75,1].map(k=>base.clone().addScaledVector(out,.25+1.7*k*k).setY(k*(H+2.6)));
      kit.sweep(pts,side?new T.Vector3(0,0,1):new T.Vector3(1,0,0),.85,.85,c.cream,MAT.BETON,k=>1.15-.6*k);
      kit.box(a,2.3,b,side?1.12:.98,1.1,side?.98:1.12,c.navy,MAT.UNI,{c:.08});
    }
    const p=side?[new T.Vector3(x-s*.5,1.2,-L/2),new T.Vector3(x-s*.5,1.2,L/2)]:[new T.Vector3(-L/2,1.2,z-s*.5),new T.Vector3(L/2,1.2,z-s*.5)];
    kit.glassPane(p[0],p[1],H-1.4);
  }
  for(const s of [-1,1]){
    hotel(kit,0,s*71,s>0?Math.PI:0,46,4);
    hotel(kit,s*66,s*46,s>0?-Math.PI/2:Math.PI/2,26,3);
    hotel(kit,-s*66,s*40,s>0?Math.PI/2:-Math.PI/2,20,2);
    if(map.style==='quai'){
      kit.arch(-51,s*13,51,s*13,0,21,2.6,1.5);
      kit.arch(-51,s*34,51,s*34,0,17,1.8,1.1);
    }else if(map.style==='prisme'){
      kit.arch(-51,s*8,51,s*30,0,20,2.2,1.4);
      kit.arch(-51,s*30,51,s*8,0,20,2.2,1.4);
    }else kit.arch(-51,s*50,51,s*50,0,16,2.4,1.4);
  }
}
function hotel(kit,x,z,yaw,w,floors){
  const c=kit.c,cos=Math.cos(yaw),sin=Math.sin(yaw),at=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
  for(let f=0;f<floors;f++){
    const y=f*4.6-1,shrink=w-f*5.5,depth=10-f*1.4;
    const contour=roundTerrace(shrink,depth);
    kit.loft(contour,[{y:0,out:-.3,tint:c.cream,kind:MAT.BETON},{y:.2,out:0,tint:c.navy},{y:.62,out:0,tint:c.cream},{y:.95,out:0,tint:c.cream}],
      kit.matrix(x,y+3.7,z,yaw),{top:c.deck,bottom:c.under});
    const [bx,bz]=at(0,-1.4);
    kit.box(bx,y+1.85,bz,shrink-5,3.7,depth-3,c.cream,MAT.BETON,{yaw,c:.5});
    const n=Math.max(2,Math.round((shrink-7)/5.5));
    for(let i=0;i<n;i++){
      const u=((i+.5)/n-.5)*(shrink-7),[px,pz]=at(u,depth/2-2.86);
      if((i+f)%3===1)kit.aquariumPane(px,y+1.9,pz,(shrink-7)/n-1.1,2.6,yaw);
      else kit.plate(px,y+1.9,pz,(shrink-7)/n-1.1,2.5,.1,f%2?c.navy:c.warm,f%2?MAT.METAL:MAT.LUEUR,yaw);
    }
    for(const u of [-1,1]){
      const [gx,gz]=at(u*shrink*.33,depth/2-1);
      kit.bush(gx,y+4.6,gz,1.6);kit.bush(gx+1,y+4.6,gz,1.3);
    }
  }
  for(const u of [-1,1]){const [px,pz]=at(u*w*.4,4);kit.palm(px,pz,9+2*kit.rng(),-1);}
}
function roundTerrace(w,d){
  const r=Math.min(d*.48,4.5),out=[];
  [[1,1],[-1,1],[-1,-1],[1,-1]].forEach(([a,b],i)=>{
    for(let k=0;k<=6;k++){const t=(i+k/6)*Math.PI/2,nx=Math.cos(t),nz=Math.sin(t);out.push({x:a*(w/2-r)+nx*r,z:b*(d/2-r)+nz*r,nx,nz});}
  });
  return out.reverse();
}
export {LANES};

// Matériaux partagés des arènes : une « peinture » unique pour tout l'opaque (la nature de la
// surface voyage par sommet), un verre, et une vitre d'aquarium à profondeur simulée.
import * as T from 'three';
import {GLOBAL_UNIFORMS} from '../render/shaderMods.js';
import {waterTexture} from '../render/water.js';
import {WET,WET_GLSL} from '../render/wet.js';
import {ECO} from '../render/profil.js';

/**
 * Profil léger : même peinture, mêmes flaques, mais éclairage simple (Lambert, sans reflets) et bruits lus dans une
 * texture au lieu d'être calculés. À peu près deux fois moins de travail par pixel sur un PC sans carte graphique.
 */
const matiere=(o)=>ECO.on?new T.MeshLambertMaterial({vertexColors:true,transparent:!!o.transparent,opacity:o.opacity??1,side:o.side??T.FrontSide,depthWrite:o.depthWrite??true}):new T.MeshStandardMaterial(o);
/** Lumière ambiante que les reflets d'environnement apportaient. */
export const ECO_AMBIANCE=`reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.2,.235,.26);`;

// Reflets de l'eau du dôme sur tout ce qui regarde vers le haut (sol, dalles, rampes, couverts).
export const DOME={uWaterTex:{value:null},uDomeTint:{value:new T.Color(0xfff0d0)},uDomeGain:{value:1}};
export const DOME_CAUSTICS=`
float domeWeb(vec2 p,float t){
#ifdef ECO
 return texture2D(uWaterTex,p*.074+t*vec2(.006,.004)).r*1.1;
#endif
 vec2 q=p*.074,w=texture2D(uWaterTex,q*.7+t*vec2(.011,-.008)).gb-.5;
 float a=texture2D(uWaterTex,q+w.x*vec2(.2,.15)+t*vec2(.006,.004)).r;
 return a*(.45+1.1*texture2D(uWaterTex,q*1.31-w.x*vec2(.14,.1)-t*vec2(.007,.005)).r+.5*texture2D(uWaterTex,q*.23).g);
}`;

export function paintMaterial(trim={metal:.6,rough:.34}){
  const m=matiere({vertexColors:true,roughness:.62,metalness:0}),eco=ECO.on;
  if(eco)m.defines={ECO:1};
  m.onBeforeCompile=s=>{
    DOME.uWaterTex.value=waterTexture();Object.assign(s.uniforms,DOME,WET,{uTime:GLOBAL_UNIFORMS.uTime,uTrim:{value:new T.Vector2(trim.metal,trim.rough)}});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aKind;varying float vKind;varying vec3 vSpot;varying vec3 vFace;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvKind=aKind;vSpot=position;vFace=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying float vKind;varying vec3 vSpot;varying vec3 vFace;
uniform sampler2D uWaterTex;uniform float uTime,uDomeGain;uniform vec3 uDomeTint;uniform vec2 uTrim;
${DOME_CAUSTICS}
${WET_GLSL}
#ifdef ECO
float kHash(vec3 p){return texture2D(uWaterTex,p.xz*.137+p.y*.219).b;}
float kNoise(vec3 p){return texture2D(uWaterTex,p.xz*.06+p.y*vec2(.047,.071)).g;}
float kPores(vec3 p){return smoothstep(.25,.6,texture2D(uWaterTex,p.xz*.05+p.y*vec2(.043,.061)).b);}
#else
float kHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float kNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(kHash(i),kHash(i+vec3(1,0,0)),f.x),mix(kHash(i+vec3(0,1,0)),kHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(kHash(i+vec3(0,0,1)),kHash(i+vec3(1,0,1)),f.x),mix(kHash(i+vec3(0,1,1)),kHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float kPores(vec3 p){vec3 i=floor(p),f=fract(p);float d=1.;
 for(int x=0;x<=1;x++)for(int y=0;y<=1;y++)for(int z=0;z<=1;z++){vec3 g=vec3(x,y,z);d=min(d,length(g+.55*(vec3(kHash(i+g),kHash(i+g+7.1),kHash(i+g+13.7))-.5)-f));}
 return smoothstep(.12,.46,d);}
#endif
float kSeam(float v,float step_){float a=abs(fract(v/step_)-.5)*step_,w=fwidth(v);return (1.-smoothstep(.012,.02+w,step_*.5-a))*(1.-smoothstep(.05,.35,w));}
float kBump=0.,kRough=.5;`)
    .replace('#include <color_fragment>',`#include <color_fragment>
int kind=int(vKind+.5);
if(kind==1||kind==3){
 vec3 n=abs(vFace);
 vec2 q=n.y>.6?vSpot.xz:(n.x>n.z?vSpot.zy:vSpot.xy);
 float seam=kind==3?max(kSeam(vSpot.x,2.4),kSeam(vSpot.z,2.4)):max(kSeam(q.x,3.2),n.y>.6?kSeam(q.y,3.2):0.);
 float grain=kNoise(vSpot*vec3(.35,.5,.35))*.6+kNoise(vSpot*5.)*.4;
 diffuseColor.rgb*=(.94+.1*grain)*(1.-.34*seam);
 if(kind==1&&n.y<.6)diffuseColor.rgb*=mix(.84,1.,smoothstep(0.,.9,vSpot.y));
}
if(kind==7)diffuseColor.rgb*=.9+.16*kNoise(vSpot*vec3(9.,3.,9.));
if(kind==8){ // écailles émaillées
 vec3 n=abs(vFace);vec2 q=(n.y>.6?vSpot.xz:(n.x>n.z?vSpot.zy:vSpot.xy))*vec2(3.4,4.6);
 float row=floor(q.y);vec2 f=vec2(fract(q.x+.5*mod(row,2.))-.5,fract(q.y));
 float arc=length(vec2(f.x,(1.-f.y)*.62))-.56,w=fwidth(q.x)+fwidth(q.y),far=1.-smoothstep(.4,1.2,w);
 float line=(1.-smoothstep(.0,.05+w*.5,abs(arc)))*far;
 diffuseColor.rgb*=mix(1.,.74+.5*kHash(vec3(floor(q.x+.5*mod(row,2.)),row,2.)),.55*far)*(.86+.3*f.y*far);
 diffuseColor.rgb=mix(diffuseColor.rgb,uDomeTint*.72,line*.5);kRough=.26;
}
if(kind==9){ // tôle à relief
 vec2 q=vSpot.xz*3.2;vec2 f=fract(q)-.5;float odd=mod(floor(q.x)+floor(q.y),2.);f=odd>.5?f.yx:f;
 float bar=(1.-smoothstep(.0,.12,abs(f.x)-.07))*(1.-smoothstep(.28,.36,abs(f.y))),far=1.-smoothstep(.2,.7,fwidth(q.x)+fwidth(q.y));
 diffuseColor.rgb*=1.+(.2*bar-.05)*far;kRough=.4;
}
if(kind==10)kRough=.12;
if(kind==6)diffuseColor.rgb*=mix(1.12,.5,smoothstep(.3,.42,abs(fract((vSpot.x+vSpot.z)*2.6)-.5))*(1.-smoothstep(.25,.6,fwidth((vSpot.x+vSpot.z)*2.6))));
if(kind==2){
 kBump=kPores(vSpot*5.)*.7+kPores(vSpot*13.+3.)*.3*(1.-smoothstep(5.,14.,vViewPosition.z))+.3*smoothstep(5.,14.,vViewPosition.z);
 diffuseColor.rgb*=mix(.42,1.08,kBump)*(.9+.2*kNoise(vSpot*1.4));
}
vec3 wTint,wBump;float wetK=wetCoat(vSpot,vFace,vViewPosition.z,wTint,wBump);
diffuseColor.rgb=mix(diffuseColor.rgb,wTint,wetK*.93);`)
    .replace('#include <roughnessmap_fragment>',`float roughnessFactor=kind==4?.28:kind==7?uTrim.y:kind==3?.5:kind==2?.82:kind==1?.6:kRough;roughnessFactor=mix(roughnessFactor,.1,wetK);`)
    .replace('#include <metalnessmap_fragment>',`float metalnessFactor=kind==4?.72:kind==7?uTrim.x:kind==9?.35:0.;metalnessFactor*=1.-wetK;`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
#ifndef ECO
if(kind==2){vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition),r1=cross(b,normal),r2=cross(normal,a);
 float det=dot(a,r1);vec3 g=sign(det)*(dFdx(kBump)*r1+dFdy(kBump)*r2);
 normal=normalize(abs(det)*normal-.09*g*(1.-wetK)*(1.-smoothstep(12.,40.,vViewPosition.z)));}
#endif
if(wetK>.01)normal=normalize(normal+(viewMatrix*vec4(wBump*wetK,0.)).xyz);`)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
if(wetK>.5)totalEmissiveRadiance+=diffuseColor.rgb*.16;
else if(kind==5)totalEmissiveRadiance+=diffuseColor.rgb*1.15;
else if(kind==10){float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);totalEmissiveRadiance+=diffuseColor.rgb*(.75+.35*vFace.y)+mix(diffuseColor.rgb,vec3(1.),.6)*rim*.9;}
// Rebond du sol clair sous les dalles et passerelles : aucune sous-face ne tombe au noir.
else totalEmissiveRadiance+=diffuseColor.rgb*vec3(.34,.3,.26)*smoothstep(.2,1.,-vFace.y);`)
    // Reflets d'eau : seulement là où la lumière du dôme arrive.
    .replace('#include <opaque_fragment>',`if(kind!=5&&kind!=10){float up=smoothstep(.15,.85,vFace.y)+.16*(1.-abs(vFace.y));
 outgoingLight+=(reflectedLight.directDiffuse*1.5+reflectedLight.indirectDiffuse*.55)*uDomeTint*domeWeb(vSpot.xz+vSpot.y*.6,uTime)*up*uDomeGain*(1.-.75*wetK)*(1.-smoothstep(45.,110.,vViewPosition.z)*.6);}
#include <opaque_fragment>`);
  };
  if(eco){const f=m.onBeforeCompile;m.onBeforeCompile=s=>{f(s);s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+ECO_AMBIANCE);};}
  m.customProgramCacheKey=()=>'peinture-dome'+eco;
  return m;
}
export function glassMaterial(){
  return matiere({vertexColors:true,transparent:true,opacity:.2,roughness:.08,metalness:0,side:T.DoubleSide,depthWrite:false});
}
export function aquariumMaterial(){
  const m=matiere({vertexColors:true,roughness:.08,metalness:0});
  m.onBeforeCompile=s=>{
    DOME.uWaterTex.value=waterTexture();Object.assign(s.uniforms,WET,{uTime:GLOBAL_UNIFORMS.uTime,uWaterTex:DOME.uWaterTex});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vPane;varying vec2 vSlide;varying vec3 vSpot;varying vec3 vFace;')
      .replace('#include <project_vertex>',`#include <project_vertex>
vPane=uv;vSpot=position;vFace=normal;
// Glissement de parallaxe : décale les plans du fond selon l'angle de vue.
vec3 pn=normalize(normalMatrix*normal),pt=normalize(cross(vec3(0,1,0),normal)),vd=normalize(-mvPosition.xyz);
vec3 ptv=normalize(normalMatrix*pt);vSlide=vec2(dot(vd,ptv),dot(vd,normalize(normalMatrix*vec3(0,1,0))))/max(.35,dot(vd,pn));`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
uniform float uTime;uniform sampler2D uWaterTex;varying vec2 vPane;varying vec2 vSlide;varying vec3 vSpot;varying vec3 vFace;
${WET_GLSL}
float aHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec4 aFish(vec2 p,float seed,float speed){
 vec2 g=vec2(1.5,.62);p.x+=uTime*speed;vec2 id=floor(p/g);float h=aHash(id+seed);
 vec2 q=(fract(p/g)-.5)*g-vec2((h-.5)*.5,(aHash(id+seed+3.)-.5)*.26+.03*sin(uTime*2.+h*6.));
 q.x*=speed>0.?1.:-1.;
 float body=length(q*vec2(1.,2.1))-.15,tail=max(abs(q.y)-(q.x-.1)*.75,abs(q.x-.19)-.075);
 float a=(1.-smoothstep(-.012,.012,min(body,tail)))*step(.42,h);
 vec3 c=h<.62?vec3(1.,.72,.12):h<.8?vec3(1.,.4,.16):vec3(.95,1.,1.);
 c=mix(c,c*.35,smoothstep(.02,.03,abs(fract(q.x*7.)-.5)-.36));
 return vec4(c,a);}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
{
 float h=clamp(vPane.y,0.,1.);
 vec2 p=vec2(vPane.x,vPane.y*2.6);
 vec3 deep=vec3(.01,.16,.34),clear=diffuseColor.rgb;
 vec3 w=mix(deep,clear,pow(h,.75));
 float ray=sin((p.x-vSlide.x*1.2)*2.3+sin(uTime*.4)*.6)*sin((p.x-vSlide.x*1.2)*5.1-uTime*.3);
 w+=vec3(.28,.5,.45)*smoothstep(.15,1.,ray)*h*.55;
 // Récif de fond puis de premier plan.
 float x1=p.x-vSlide.x*1.1,x2=p.x-vSlide.x*.35;
 float r1=.62+.2*sin(x1*2.1)+.14*sin(x1*5.3+1.),r2=.32+.16*sin(x2*3.1+2.)+.12*abs(sin(x2*7.7));
 w=mix(w,vec3(.05,.3,.42),smoothstep(.03,-.03,p.y-vSlide.y*.2-r1));
 vec4 f=aFish(p-vSlide*.8,1.,.22);w=mix(w,mix(f.rgb,w,.35),f.a);
 vec3 rc=mix(vec3(1.,.42,.3),mix(vec3(.62,.3,.9),vec3(1.,.72,.2),step(.6,aHash(vec2(floor(x2*1.3),2.)))),step(.35,aHash(vec2(floor(x2*1.3),5.))));
 w=mix(w,rc*(.45+.9*clamp(p.y,0.,1.)),smoothstep(.02,-.02,p.y-r2));
 f=aFish(p-vSlide*.25+vec2(.4,.3),9.,-.34);w=mix(w,f.rgb,f.a);
 diffuseColor.rgb=w;
}
vec3 wTint,wBump;float wetK=wetCoat(vSpot,vFace,vViewPosition.z,wTint,wBump);
diffuseColor.rgb=mix(diffuseColor.rgb,wTint,wetK*.9);`)
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nif(wetK>.01)normal=normalize(normal+(viewMatrix*vec4(wBump*wetK,0.)).xyz);')
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*mix(.62,.16,wetK);diffuseColor.rgb*=mix(.45,1.,wetK);');
  };
  return m;
}

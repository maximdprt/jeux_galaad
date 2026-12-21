// Matériaux partagés des arènes : une « peinture » unique pour tout l'opaque (la nature de la
// surface voyage par sommet), un verre, et une vitre d'aquarium à profondeur simulée.
import * as T from 'three';
import {GLOBAL_UNIFORMS} from '../render/shaderMods.js';

export function paintMaterial(){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:0});
  m.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float aKind;varying float vKind;varying vec3 vSpot;varying vec3 vFace;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvKind=aKind;vSpot=position;vFace=normal;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying float vKind;varying vec3 vSpot;varying vec3 vFace;
float kHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float kNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(kHash(i),kHash(i+vec3(1,0,0)),f.x),mix(kHash(i+vec3(0,1,0)),kHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(kHash(i+vec3(0,0,1)),kHash(i+vec3(1,0,1)),f.x),mix(kHash(i+vec3(0,1,1)),kHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float kPores(vec3 p){vec3 i=floor(p),f=fract(p);float d=1.;
 for(int x=0;x<=1;x++)for(int y=0;y<=1;y++)for(int z=0;z<=1;z++){vec3 g=vec3(x,y,z);d=min(d,length(g+.55*(vec3(kHash(i+g),kHash(i+g+7.1),kHash(i+g+13.7))-.5)-f));}
 return smoothstep(.12,.46,d);}
float kSeam(float v,float step_){float a=abs(fract(v/step_)-.5)*step_,w=fwidth(v);return (1.-smoothstep(.012,.02+w,step_*.5-a))*(1.-smoothstep(.05,.35,w));}
float kBump=0.;`)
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
if(kind==6)diffuseColor.rgb*=mix(1.12,.5,smoothstep(.3,.42,abs(fract((vSpot.x+vSpot.z)*2.6)-.5))*(1.-smoothstep(.25,.6,fwidth((vSpot.x+vSpot.z)*2.6))));
if(kind==2){
 kBump=kPores(vSpot*5.)*.7+kPores(vSpot*13.+3.)*.3*(1.-smoothstep(5.,14.,vViewPosition.z))+.3*smoothstep(5.,14.,vViewPosition.z);
 diffuseColor.rgb*=mix(.42,1.08,kBump)*(.9+.2*kNoise(vSpot*1.4));
}`)
    .replace('#include <roughnessmap_fragment>',`float roughnessFactor=kind==4?.28:kind==3?.5:kind==2?.82:kind==1?.6:.5;`)
    .replace('#include <metalnessmap_fragment>',`float metalnessFactor=kind==4?.72:0.;`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
if(kind==2){vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition),r1=cross(b,normal),r2=cross(normal,a);
 float det=dot(a,r1);vec3 g=sign(det)*(dFdx(kBump)*r1+dFdy(kBump)*r2);
 normal=normalize(abs(det)*normal-.09*g*(1.-smoothstep(12.,40.,vViewPosition.z)));}`)
    .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
if(kind==5)totalEmissiveRadiance+=diffuseColor.rgb*1.15;
// Rebond du sol clair sous les dalles et passerelles : aucune sous-face ne tombe au noir.
else totalEmissiveRadiance+=diffuseColor.rgb*vec3(.34,.3,.26)*smoothstep(.2,1.,-vFace.y);`);
  };
  return m;
}
export function glassMaterial(){
  return new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.26,roughness:.08,metalness:0,side:T.DoubleSide,depthWrite:false});
}
export function aquariumMaterial(){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.08,metalness:0});
  m.onBeforeCompile=s=>{
    s.uniforms.uTime=GLOBAL_UNIFORMS.uTime;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vPane;varying vec2 vSlide;')
      .replace('#include <project_vertex>',`#include <project_vertex>
vPane=uv;
// Glissement de parallaxe : décale les plans du fond selon l'angle de vue.
vec3 pn=normalize(normalMatrix*normal),pt=normalize(cross(vec3(0,1,0),normal)),vd=normalize(-mvPosition.xyz);
vec3 ptv=normalize(normalMatrix*pt);vSlide=vec2(dot(vd,ptv),dot(vd,normalize(normalMatrix*vec3(0,1,0))))/max(.35,dot(vd,pn));`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
uniform float uTime;varying vec2 vPane;varying vec2 vSlide;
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
}`)
    .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.62;diffuseColor.rgb*=.45;');
  };
  return m;
}

// Image des zones mouillées : le champ de src/world/wet.js dans une texture 3D, lue par les matériaux de l'arène.
import * as T from 'three';
import { NX, NY, NZ } from '../world/wet.js';

const texture = new T.Data3DTexture(new Uint8Array(NX * NY * NZ * 2), NX, NY, NZ);
texture.format = T.RGFormat;
texture.minFilter = texture.magFilter = T.LinearFilter;
texture.unpackAlignment = 1;
texture.needsUpdate = true;

export const WET = { uWet: { value: texture }, uWetA: { value: new T.Color(0xff7121) }, uWetB: { value: new T.Color(0x3377ff) } };

/** Envoie au GPU les seules briques qui ont changé. */
export function uploadWet(renderer, wet) {
  if (!wet.changed) return;
  const handle = renderer.properties.get(texture).__webglTexture;
  if (!handle) { texture.image.data.set(wet.data); texture.needsUpdate = true; return; }
  const gl = renderer.getContext();
  renderer.state.activeTexture(gl.TEXTURE0);
  renderer.state.bindTexture(gl.TEXTURE_3D, handle);
  for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_IMAGE_HEIGHT, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_IMAGES, 0]]) (renderer.state.pixelStorei ? renderer.state : gl).pixelStorei(k, v);
  wet.drain((x, z, w, d, bytes) => gl.texSubImage3D(gl.TEXTURE_3D, 0, x, 0, z, w, NY, d, gl.RG, gl.UNSIGNED_BYTE, bytes));
  renderer.state.unbindTexture();
}

/** `wetCoat` : couverture 0..1, couleur de l'eau et normale déformée au point monde `p` (il faut uWaterTex et uTime). */
export const WET_GLSL = /* glsl */ `
uniform highp sampler3D uWet;uniform vec3 uWetA,uWetB;
float wetCoat(vec3 p,vec3 n,float dist,out vec3 tint,out vec3 bump){
 tint=vec3(0.);bump=vec3(0.);
 vec2 r=textureLod(uWet,((p+n*.04)*2.+vec3(96.5,.5,116.5))/vec3(${NX}.,${NY}.,${NZ}.),0.).rg;
 float m=max(r.r,r.g);
 if(m<.3)return 0.;
 bool wall=abs(n.y)<.5;
 vec2 q=wall?vec2(abs(n.x)>abs(n.z)?p.z:p.x,p.y*.42+uTime*.22):p.xz;
 vec3 g=textureLod(uWaterTex,q*.16,0.).rgb,h=textureLod(uWaterTex,q*.37+vec2(uTime*.021,-uTime*.016),1.).rgb;
 float v=m+(g.g-.5)*.38+(h.g-.5)*.16+(h.b-.5)*.04,e=.012+.0011*dist,k=smoothstep(.5-e,.5+e,v);
 if(k<=0.)return 0.;
 // Frontière entre deux eaux : la plus forte l'emporte, avec le même bord ondulé.
 vec3 body=mix(uWetB,uWetA,smoothstep(-.03,.03,r.r-r.g+(g.b-.5)*.12));
 float web=smoothstep(.45,.95,h.r+g.r*.35),rim=1.-smoothstep(.53,.6+e,v);
 body=pow(body,vec3(1.35));
 tint=body*(.6+.36*g.g)+body*web*.34+vec3(.035)*web;
 tint=mix(tint,mix(body,vec3(1.),.62),rim*.75);
 float near=1.-smoothstep(10.,34.,dist);
 bump=(vec3(h.r-.5,0.,h.b-.5)*.34+vec3(g.b-.5,0.,g.g-.5)*.3)*near;
 if(wall)bump=(abs(n.x)>abs(n.z)?bump.yzx:bump.xzy)*1.2;
 return k;
}`;

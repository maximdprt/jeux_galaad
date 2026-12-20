import {aquarium} from './aquarium.js';
import * as T from 'three';

import FloorWorker from './floor.worker.js?worker&inline';
import {bake} from './floorBake.js';
import { MAPS, HALF_X as X, HALF_Z as Z } from './courts.js';
const S=7,W=2*X*S,H=2*Z*S;
const floors=new Map();
export async function prepareFloors(){
  await Promise.all(MAPS.map(map=>new Promise(resolve=>{
    let worker;
    const job={map,X,Z,S};
    function done(pixels){
      worker?.terminate();
      floors.set(map.id,pixels);
      resolve();
    }
    try{
      worker=new FloorWorker();
      worker.onmessage=e=>done(e.data);
      worker.onerror=e=>{e.preventDefault();done(bake(job))};
      worker.postMessage(job);
    }catch{done(bake(job))}
  })));
}
export class CourtFloor {
  constructor(arena){
    this.arena=arena;
    this.data=floors.get(arena.map.id)??bake({map:arena.map,X,Z,S});

    this.tex=new T.DataTexture(this.data,W,H);
    this.tex.colorSpace=T.SRGBColorSpace;
    this.tex.magFilter=T.LinearFilter;
    this.tex.minFilter=T.LinearMipMapLinearFilter;
    this.tex.generateMipmaps=true;
    this.tex.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(2*X,2*Z),new T.MeshStandardMaterial({map:this.tex,roughness:.24,transparent:true,opacity:.44,depthWrite:false}));
    arena.school=aquarium(arena,X,Z);
    mesh.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 panel=abs(fract(vMapUv*vec2(24.,29.))-.5);
      float edge=smoothstep(.482,.498,max(panel.x,panel.y));
      float ripple=sin(vMapUv.x*202.+sin(vMapUv.y*170.)*3.)+cos(vMapUv.y*194.+sin(vMapUv.x*116.)*2.);
      diffuseColor.rgb=mix(diffuseColor.rgb+vec3(.12,.33,.36)*smoothstep(1.52,2.,ripple),vec3(.81,.98,1.),edge);
      diffuseColor.a+=edge*.51;`);
    };
    mesh.rotation.x=-Math.PI/2;
    mesh.receiveShadow=true;
    arena.root.add(mesh);
    this.tex.needsUpdate=true;
  }
}

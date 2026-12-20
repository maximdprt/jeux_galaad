import {bake} from './floorBake.js';
self.onmessage=({data})=>{
  const pixels=bake(data);
  self.postMessage(pixels,[pixels.buffer]);
};

// Plans des trois arènes, en données pures (envoyées telles quelles au worker du sol et à la mini-carte).
// Repère : x de -48 à 48, z de -58 à 58, base de l'équipe 1 côté z positif. Toute pièce est posée avec
// son image par demi-tour (x,z) -> (-x,-z) : les deux équipes ont exactement la même carte.
import {Vector3} from 'three';
export const HALF_X=48, HALF_Z=58;
export const LANES=[-16,-8,0,8,16];
const Q=Math.PI/4;

// dalles  [x, z, largeur, profondeur, hauteur, angle]
// rampes  [x bas, z bas, x haut, z haut, largeur, hauteur basse, hauteur haute]
// blocs   [x, z, largeur, profondeur, hauteur, genre, teinte]
// etage   blocs posés sur une dalle : [..., hauteur du sol]
// tours   [x, z, rayon, hauteur]  (aquariums cylindriques)
const quai={
  decks:[[18,0,6,8,4],[34,0,8,54,8],[18,28,6,16,4],[-18,28,6,16,4],[0,41.5,42,11,4]],
  solo:[[0,0,30,4.8,4]],
  ramps:[
    [18,13,18,4,5,0,4],[-18,13,-18,4,5,0,4],[21,0,30,0,5,4,8],
    [21,23.5,30,23.5,5,4,8],[-21,23.5,-30,23.5,5,4,8],
    [6.5,27,6.5,36,4.5,0,4],[-6.5,27,-6.5,36,4.5,0,4]],
  towers:[[25.5,13,2.2,6.4],[-25.5,13,2.2,6.4],[10.5,20.5,1.5,3.2],[43.5,-27,2,5]],
  blocks:[
    [-3.6,12.4,6,1.7,1.65,'corail',0],[9.6,8.6,1.8,5,1.5,'corail',1],[-10.4,7.4,1.8,4.6,1.6,'corail',0],
    [-11.5,18.5,5,1.8,1.6,'corail',1],[25.5,6.4,4.4,1.8,1.5,'bac',0],[-25.5,6.4,4.4,1.8,1.5,'bac',0],
    [34,9,3,1.7,1.5,'corail',1],[34,-15.5,3,1.7,1.5,'corail',0],[35,33,6,1.8,1.7,'corail',0],[-33,33,6,1.8,1.7,'corail',1],
    [43.4,11,5,1.8,1.6,'corail',0],[42.6,26,1.8,5,1.6,'corail',1],[-43,37,5,1.8,1.7,'bac',0],
    [13,31.5,2.6,4,2.3,'aquarium',0],[-13,31.5,2.6,4,2.3,'aquarium',0],[26.5,30.5,4.4,1.8,1.6,'corail',1],[-26.5,31,4.4,1.8,1.6,'corail',0]],
  upper:[
    [35.2,5.6,1.8,4.4,1.4,'corail',0,8],[34.6,-5.4,1.8,3.6,1.2,'bac',0,8],[34.4,16.8,4,1.6,1.4,'corail',1,8],[33.2,-26,2.6,1.4,1.1,'bac',0,8],
    [0,41.5,5.6,1.9,1.4,'corail',1,4],[-12.6,40.6,2.2,4.4,1.2,'bac',0,4],[12.6,42.4,2.2,4.4,1.2,'bac',0,4],[9,0,2.8,1.1,1.1,'bac',0,4]],
  glassAreas:[[3,15,12,12],[-2,27,11,12],[43.5,0,5,24]],
  glassSolo:[[0,0,13,18]],
  pads:[
    {x:34,z:41,to:[34,8,21],kind:'high'},{x:-34,z:41,to:[-34,8,21],kind:'high'},
    {x:43.6,z:17,to:[35.5,8,13],kind:'upper'},{x:43.6,z:-17,to:[35.5,8,-13],kind:'upper'},
    {x:11.5,z:14.5,to:[9,4,.5],kind:'mid'}],
  anchors:[[0,10.5,22],[26,12,12],[-26,12,12],[34,13.5,26],[-34,13.5,26],[14,9.5,0]],
  springs:[[25.5,18.5]],
  palms:[[29,50,6],[-29,51,7],[12,52.5,6],[-12,52,5.5],[45,46,6.5],[-45,44.5,6]],
  planters:[[29,50,6,3],[-29,51,6,3],[12,52.5,7,2.6],[-12,52,7,2.6],[45,46,3,5],[-45,44.5,3,5]]
};

const docks={
  decks:[
    [14.5,9,5,30,4],[31.5,9,5,30,4],[23,-3.5,12,5,4],[23,21.5,12,5,4],[37,20,6,6,4],
    [38,-4,10,24,8],[34.5,-28,11,6,4],[14.5,30,5,12,4],[0,41.5,42,11,4]],
  solo:[[0,0,24,5,4]],
  ramps:[
    [23,33,23,24,7,0,4],[23,-15,23,-6,7,0,4],[37.4,17,37.4,8,5.2,4,8],[37.4,-25,37.4,-16,5.2,4,8],
    [20,-28,29,-28,5,0,4],[-30,41.5,-21,41.5,5,0,4]],
  towers:[[-15.5,17,2,4.4],[43.6,27.5,2.2,5],[8.6,20.5,1.6,3.2]],
  blocks:[
    [-3.8,13,6.4,2.5,2.4,'conteneur',0],[7.5,11.6,2.5,6.2,2.4,'conteneur',1],[9.4,-7.6,1.8,4.8,1.5,'corail',0],
    [23,5.4,6.2,2.5,2.4,'conteneur',2],[20.4,13.4,2.5,6.2,2.4,'conteneur',0],[26.2,14.4,2,4.4,1.5,'corail',1],
    [-27.5,20.5,6.2,2.5,2.4,'conteneur',1],[-10.6,25.5,5,1.8,1.6,'corail',1],[-41.8,18,2.5,6.2,2.4,'conteneur',3],
    [31.5,3,2.4,3,1.5,'bac',0],[31.5,15,2.4,3,1.5,'bac',0],[38.5,1.5,5,1.8,1.6,'corail',0],[38,-11,2.5,6.2,2.4,'conteneur',3],
    [43.4,14,5,1.8,1.6,'corail',0],[29,37,6.2,2.5,2.4,'conteneur',2],[-6.5,31.5,6.2,2.5,2.4,'conteneur',2],[7.6,31.5,5,1.8,1.6,'corail',0],
    [38,38.5,2.5,6.2,2.4,'conteneur',0],[-43,34,5,1.8,1.7,'corail',1]],
  upper:[
    [-1,41.6,6.2,2.5,2.4,'conteneur',1,4],[9,43.4,4.4,1.8,1.4,'corail',0,4],[-13,40,2.2,4,1.2,'bac',0,4],
    [32.7,6.5,1.4,4,1.3,'corail',0,4],[27.6,21.3,1.4,2.4,1.1,'bac',0,4],[16.2,9,1.2,3.4,1.1,'bac',0,4],
    [35.4,-4.4,2.5,6.2,2.4,'conteneur',2,8],[40.8,3,1.7,4,1.3,'corail',1,8]],
  glassAreas:[[-4,14,11,14],[2,27,11,12],[23.2,8.8,11,18]],
  glassSolo:[[0,0,14,14]],
  pads:[
    {x:-34,z:41,to:[-38,8,13],kind:'high'},{x:34,z:41,to:[37,4,20],kind:'high'},
    {x:45.8,z:-6,to:[41.4,8,-6],kind:'upper'},{x:-10.6,z:-15.5,to:[-8,4,-.5],kind:'mid'}],
  anchors:[[0,10.5,19],[23,10.5,9],[38,13.5,-17],[38,13.5,10],[-12,9.5,12]],
  springs:[[27.8,30.2]],
  palms:[[27,51,6.5],[-27,52,6]],
  planters:[[27,51,7,2.8],[-27,52,7,2.8],[9,52.5,6,2.4],[-9,52.5,6,2.4]],
  cranes:[[38,-4,14,13]]
};

const prisme={
  decks:[
    [20,0,5,18.64,4],[14.14,14.14,5,18.64,4,-Q],[14.14,-14.14,5,18.64,4,Q],
    [30,-12.5,12,13,8],[25.25,5.5,5.5,5,4],[32.5,-30.5,8,5,4],[31,13,6,22,4],
    [17.3,-7.3,4,16.6,8,Math.atan2(.922,-.387)],[0,41.5,42,11,4]],
  solo:[],
  ramps:[
    [25.4,3,25.4,-6,5,4,8],[33,-28,33,-19,5,4,8],[19.5,-30.5,28.5,-30.5,5,0,4],[31,33,31,24,5,0,4],
    [22.5,22.5,15.9,15.9,5.4,0,4],[22.5,-22.5,15.9,-15.9,5.4,0,4],
    [13,27,13,36,4.6,0,4],[-13,27,-13,36,4.6,0,4]],
  towers:[[38.6,-12.5,2.4,12],[7.6,11.6,1.6,3.2],[41,29,2,5]],
  blocks:[
    [-3.8,12.6,6,1.7,1.65,'corail',0],[10.8,-4.5,1.8,5,1.6,'corail',1],[-9.4,9,1.8,4.4,1.5,'corail',1],
    [23.6,14.8,1.8,4.6,1.6,'corail',0],[-3.6,23.5,5.4,1.8,1.7,'corail',1],[6.6,20.4,1.8,4,1.6,'bac',0],
    [31,2.6,4,1.8,1.6,'corail',1],[31,16.5,2.4,4,1.6,'bac',0],[27,-11,1.8,5,1.6,'corail',0],[33.4,-14.5,2.4,3,1.6,'bac',0],
    [42.4,7,5,1.8,1.6,'corail',0],[42.6,18.5,1.8,5,1.7,'corail',1],[24.5,34,5,1.8,1.7,'corail',1],[-25,33.6,4.6,1.8,1.7,'corail',0],
    [0,31.5,5.4,1.8,1.7,'aquarium',0],[40,38,5,1.8,1.7,'bac',0]],
  upper:[
    [0,41.5,5.6,1.9,1.4,'corail',0,4],[-12.6,40.6,2.2,4.4,1.2,'bac',0,4],[12.6,42.4,2.2,4.4,1.2,'bac',0,4],
    [28,-13.6,1.7,4.2,1.4,'corail',0,8],[34.6,-13,1.6,3,1.2,'bac',0,8],[32.3,11,1.5,4,1.3,'corail',1,4]],
  glassAreas:[[-4,16,11,14],[3,27,11,12],[42,0,5,22]],
  glassSolo:[[0,0,16,18]],
  pads:[
    {x:-34,z:41,to:[-31,8,16],kind:'high'},{x:34,z:41,to:[31,4,17],kind:'high'},
    {x:43,z:-3.5,to:[33,8,-9],kind:'upper'},{x:-13.2,z:4.5,to:[-19.8,4,4.5],kind:'mid'}],
  anchors:[[0,13,7],[18,13,-7],[26,10,14],[33,14,-24],[-14,10,15]],
  springs:[[26.5,20]],
  palms:[],
  planters:[[27,51,7,2.8],[-27,52,7,2.8],[10,52.5,6,2.4],[-10,52.5,6,2.4]]
};

const turn=a=>a.map(([x,z,...rest])=>[-x,-z,...rest]);
const both=a=>[...a,...turn(a)];
function plan(p){
  const ramps=p.ramps.map(r=>[...r]);
  for(const [x0,z0,x1,z1,...rest] of p.ramps)ramps.push([-x0,-z0,-x1,-z1,...rest]);
  // Cloisons-aquariums du hall : une par couloir d'apparition, du sol au plafond, contre les tirs lointains.
  const screens=LANES.map(x=>[x,37.8,5.2,.9,3.45,'cloison',0]);
  // Leurs ailes vers l'avant ferment aussi les tirs en biais venus des positions hautes.
  const wings=LANES.flatMap(x=>[-1,1].map(s=>[x+s*2.25,35.7,.7,3.3,2.45,'aile',0]));
  // [x,y,z] : le point tourne, la hauteur reste.
  const points=a=>a.flatMap(([x,y,z])=>[[x,y,z],[-x,y,-z]]);
  return {
    decks:[...both(p.decks),...p.solo],ramps,towers:both(p.towers),upper:both(p.upper),blocks:both([...p.blocks,...screens,...wings]),
    glassAreas:[...both(p.glassAreas),...p.glassSolo].map(([x,z,w,d])=>({x,z,w,d})),
    pads:p.pads.flatMap(a=>[a,{...a,x:-a.x,z:-a.z,to:[-a.to[0],a.to[1],-a.to[2]]}]),
    anchors:points(p.anchors),springs:both(p.springs),palms:both(p.palms),planters:both(p.planters),cranes:both(p.cranes||[])
  };
}
export const MAPS=[
  {id:'lagon',name:'Quai Azur',sky:'shallow',accent:0x28ebde,music:1,style:'quai',
    blurb:'Passerelle au-dessus du canal, balcons à huit mètres. Contrôle les escaliers.',...plan(quai)},
  {id:'recif',name:'Docks Corail',sky:'reef',accent:0xff8261,music:3,style:'docks',
    blurb:'Deux boucles décalées sous les grues. Déborde par les rampes larges.',...plan(docks)},
  {id:'siphon',name:'Prisme Abyssal',sky:'abyss',accent:0xb98aff,music:5,style:'prisme',
    blurb:'Gravité réduite au centre. Saute de l’anneau brisé vers les deux tours.',...plan(prisme)}
];
// Tir balistique (gravité 24) culminant 2,6 m au-dessus du plus haut des deux points.
export function launchVelocity(from,to){
  const y=.55,apex=Math.max(y,to.y+.55)+2.6,vy=Math.sqrt(48*(apex-y)),time=vy/24+Math.sqrt(2*(apex-to.y-.55)/24);
  // La traînée horizontale de l'air (0,08/s) est compensée.
  const k=(1-Math.exp(-.08*time))/.08;
  return new Vector3((to.x-from.x)/k,vy,(to.z-from.z)/k);
}

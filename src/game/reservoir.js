import * as T from 'three';

/*
 * Réservoir d'eau des armes : une capsule d'eau dont le niveau réel est coupé dans le shader
 * (ménisque, vaguelettes, bulles), et une coque de verre pour la vue FPS seulement.
 * Aucune réfraction ni texture : un appel pour l'eau, un pour le verre.
 */

const geometries = new Map();
/** Capsule couchée le long de Z, dômes compris dans `long`. */
function capsule(rayon, long, tours) {
  const key = [rayon, long, tours].join();
  let g = geometries.get(key);
  if (!g) {
    g = new T.CapsuleGeometry(rayon, Math.max(.001, long - rayon * 2), 5, tours).rotateX(Math.PI / 2);
    geometries.set(key, g);
  }
  return g;
}

const SOMMETS = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vLocal; varying vec3 vMonde; varying vec3 vNormale; varying vec3 vVue;
void main(){
  vLocal = position;
  vMonde = mat3(modelMatrix) * position;            // relatif au centre : le niveau reste horizontal quand l'arme penche
  vNormale = normalize(normalMatrix * normal);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vVue = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const EAU = /* glsl */ `
#include <fog_pars_fragment>
uniform vec3 uHaut, uCouleur; uniform float uNiveau, uRayon, uTemps, uRemous, uPente, uPlein;
varying vec3 vLocal; varying vec3 vMonde; varying vec3 vNormale; varying vec3 vVue;
float hasard(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
void main(){
  float axe = vLocal.z / uRayon, echelle = max(length(vMonde) / max(length(vLocal), 1e-4), 1e-4);
  float haut = dot(vMonde, uHaut) / (uRayon * echelle);
  float niveau = mix(-1.02, .80, uNiveau) + uPente * axe * .5
    + (sin(axe * 5.0 + uTemps * 5.0) + sin(axe * 8.3 - uTemps * 3.7)) * (.012 + .07 * uRemous);
  float sous = niveau - haut;                       // > 0 : dans l'eau
  vec3 n = normalize(vNormale), v = normalize(vVue);
  float face = abs(dot(n, v));
  vec3 profond = uCouleur * .34, clair = uCouleur * .92 + .02; // de la peinture, pas un fond de verre : franche et lisible
  vec3 c;
  if (sous < 0.0) {
    if (uPlein < .5) discard;                       // au-dessus de l'eau : vide (FPS) ou verre pâle (loin)
    c = mix(vec3(.62, .80, .88), vec3(1.0), pow(1.0 - face, 2.0)) * .75;
  } else if (gl_FrontFacing) {
    c = mix(clair, profond, smoothstep(0.0, 1.5, sous));
    c += uCouleur * .3 * pow(1.0 - face, 2.0);
    // Bulles : trois rangées qui montent, cerclées de clair
    for (int i = 0; i < 2; i++) {
      float t = 4.0 + float(i) * 3.0;
      vec2 q = vec2((axe * .8 + vLocal.x / uRayon) * t + float(i) * 3.1, haut * t - uTemps * (1.1 + uRemous * 4.0 + float(i) * .5));
      q.x += hasard(vec2(floor(q.y), float(i))) * 1.7;
      vec2 id = floor(q); float h = hasard(id);
      vec2 d = fract(q) - vec2(.3 + .4 * hasard(id + 3.7), .3 + .4 * hasard(id + 9.1));
      float r = .02 + .26 * h, l = length(d);
      float b = step(.70 - uRemous * .4, h) * (smoothstep(r, r - .07, l) * .12 + smoothstep(.06, .0, abs(l - r)) * .42);
      c += vec3(.75, .95, 1.0) * b * smoothstep(0.0, .15, sous);
    }
    c = mix(vec3(.70, .95, 1.0), c, smoothstep(.03, .09, sous)); // ménisque
  } else {
    c = mix(uCouleur * .55, vec3(.55, .85, 1.0), .16 + .07 * sin(axe * 7.0 + uTemps * 3.0)); // dessus de l'eau, vu par l'ouverture
  }
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const VERRE = /* glsl */ `
varying vec3 vLocal; varying vec3 vMonde; varying vec3 vNormale; varying vec3 vVue;
uniform float uRayon;
void main(){
  vec3 n = normalize(vNormale), v = normalize(vVue);
  float bord = pow(1.0 - abs(dot(n, v)), 2.6);
  // Deux reflets de fenêtre peints, fixes par rapport à la lumière
  float a = dot(n, normalize(vec3(-.35, .86, .36)));
  float reflet = smoothstep(.93, .97, a) * .85 + smoothstep(.80, .84, a) * smoothstep(.90, .86, a) * .28;
  float b = smoothstep(.965, .985, dot(n, normalize(vec3(.62, -.18, .76)))) * .35;
  gl_FragColor = vec4(mix(vec3(.55, .88, 1.0), vec3(1.0), reflet), clamp(.02 + bord * .42 + reflet + b, 0.0, .92));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let verre;
/** @returns {{ eau:Mesh, verre:Mesh|null, niveau(p), animer(dt,remous,pente) }} */
export function creerReservoir({ rayon, longueur, couleur }, fps) {
  const u = T.UniformsUtils.merge([T.UniformsLib.fog, {
    uHaut: { value: new T.Vector3(0, 1, 0) }, uCouleur: { value: new T.Color('#' + couleur) },
    uNiveau: { value: 1 }, uRayon: { value: rayon * .93 }, uTemps: { value: Math.random() * 20 },
    uRemous: { value: 0 }, uPente: { value: 0 }, uPlein: { value: fps ? 0 : 1 },
  }]);
  const eau = new T.Mesh(capsule(rayon * .93, longueur - rayon * .14, fps ? 30 : 14), new T.ShaderMaterial({
    uniforms: u, vertexShader: SOMMETS, fragmentShader: EAU, fog: true, side: fps ? T.DoubleSide : T.FrontSide,
  }));
  eau.name = 'Eau';
  let coque = null;
  if (fps) {
    verre ||= new T.ShaderMaterial({
      uniforms: { uRayon: { value: 1 } }, vertexShader: SOMMETS.replaceAll(/#include <fog[^\n]+/g, ''), fragmentShader: VERRE,
      transparent: true, depthWrite: false,
    });
    coque = new T.Mesh(capsule(rayon, longueur, 30), verre);
    coque.name = 'Verre';
    coque.renderOrder = 5;
  }
  return {
    eau, verre: coque,
    couleur(c) { u.uCouleur.value.copy(c); },
    niveau(p) { u.uNiveau.value = p < 0 ? 0 : p > 1 ? 1 : p; },
    animer(dt, remous = 0, pente = 0) { u.uTemps.value += dt; u.uRemous.value = remous; u.uPente.value = pente; },
  };
}

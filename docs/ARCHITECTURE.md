# Architecture — GRAVIPOULPE (FPS)

Lis d'abord `GAME_BIBLE.md`. Ce fichier fixe les contrats entre modules pour que plusieurs agents travaillent en parallèle sans se marcher dessus. **Ne modifie que les fichiers qui te sont attribués.**

## Arborescence
```
src/
  main.js              boot (orchestrateur)
  game.js              Game : boucle, états, match, glue (orchestrateur)
  config.js            TUNE (constantes de ressenti), FLAGS, DEBUG, URLP
  util/math.js         clamp, lerp, damp, bruit simplex, makeTangent, raySphere…
  util/textures.js     textures canvas (peau du poulpe, bulles, encre, étiquettes)
  render/shaderMods.js caustiques, rim light, ondulation des algues
  render/post.js       composer : bloom, vignette, passe du viewmodel
  world/environment.js ciel, brouillard, lumières, neige marine, IBL
  world/decor.js       décor procédural (algues, coraux, rochers…)
  world/planet.js      Planet : surface bruitée, décor, rochers-colliders, orbite
  world/arena.js       Arena : planètes, trou noir, anémones, perles de soin, gravité, raycast, collisions
  world/maps.js        MAPS (3 arènes), BOT_NAMES, PLAYER_COLORS
  game/body.js         Body : physique d'un poulpe (gravité sphérique, saut, encre, grappin)
  game/combatant.js    Combatant : un participant (local, bot, distant)
  game/weapons.js      WEAPONS, Projectiles (tirs physiques, explosions, trous noirs de poche)
  game/weaponMeshes.js les 3 blasters procéduraux (pointent vers -Z, userData.muzzle)
  game/octopusModel.js modèle 3e personne (bots et joueurs distants)
  game/viewmodel.js    arme + tentacules en vue à la 1re personne         (agent viewmodel)
  game/bot.js          BotBrain : IA des bots                               (agent bots)
  core/input.js        clavier/souris/manette/tactile
  core/audio.js        AudioEngine (WebAudio procédural)                    (agent audio)
  core/net.js          multijoueur (capacité room / BroadcastChannel)       (orchestrateur)
  ui/ui.js, ui/ui.css  menus + HUD (DOM)                                    (agent UI)
  fx/particles.js      FX : gouttes, nuages d'encre, bulles, éclats, taches au sol
```

## Repères et unités
- three.js r187, `import * as THREE from 'three'`. Addons : `three/examples/jsm/...`.
- Le poulpe : collider sphère de rayon 0.55 (`TUNE.radius`), œil à `body.pos + body.up * TUNE.eyeHeight`.
- Gravité sphérique : `body.up` = opposé de la gravité dominante (lissé). Tangente « avant » : `makeTangent(v, up)`.
- Vitesse de course 10 u/s, saut ≈ 2,3 u de haut, portée du grappin 36.

## Objets partagés (lecture)
`game` (instance de Game) expose :
- `game.arena` : `planets[]` (Planet : `center`, `r`, `vel`, `surfaceRadius(dir)`, `surfacePoint(dir,out,lift)`, `obstacles[] {local,r}`), `anchors[] {pos}`, `pearls[] {pos, available}`, `blackHole {pos,r}|null`, `gravityAt(pos,out)`, `raycast(origin,dir,maxDist,withAnchors)` → `{t,point,normal,kind,planet}|null`, `lineOfSight(a,b)`.
- `game.combatants` : `Combatant[]` (voir `game/combatant.js`) : `id, name, color, kind, alive, health, body (pos, vel, up, grounded, groundPlanet, ink, grapple.state), renderPos, look, eye, weapon, ammo[], wellCd, kills, deaths`.
- `game.time` (s), `game.local` (le Combatant du joueur), `game.audio`, `game.fx`.
- `WEAPONS` (game/weapons.js) : `speed, gravity, damage, splash, interval, mag, reload, ability…` (index 0 Gicleur, 1 Bombe, 2 Harpon, 3 Trou noir de poche).

## Contrat Bot (game/bot.js)
```js
export class BotBrain {
  constructor(self /* Combatant */, game /* Game */, difficulty /* 0 facile | 1 normal | 2 coriace */)
  reset()          // appelé à chaque réapparition
  think(dt)        // appelé à 60 Hz pour un bot vivant ; renvoie un BotInput
}
// BotInput :
{ moveX, moveY,            // -1..1 (avant = +moveY), dans le repère (fwd, droite) tangent à body.up
  fwd,                     // THREE.Vector3 unitaire tangent à body.up : orientation du déplacement
  look,                    // THREE.Vector3 unitaire : direction de visée (le jeu tire depuis self.eye le long de look)
  jumpPressed, jumpHeld, inkPressed, grapplePressed, grappleHeld,
  fireHeld, firePressed, wellPressed, weaponSel /* -1 ou 0..2 */, reloadPressed }
```
Le jeu fait ensuite : `self.look.copy(input.look)`, `self.fwd.copy(input.fwd)`, `self.updateEye()`, `self.body.step({...input, eye: self.eye}, arena, dt)`, puis gère tir / changement d'arme / rechargement / trou noir.

## Contrat Viewmodel (game/viewmodel.js)
```js
export class Viewmodel {
  constructor()                 // crée this.scene, this.camera (PerspectiveCamera ~68°), ses lumières
  setAspect(aspect)
  setEnvironment(texture)       // scene.environment (IBL) du monde, peut être null
  setColor(hex)                 // couleur d'encre du joueur (reconstruit les armes)
  setWeapon(index)              // 0..2, animation baisser / lever
  fire(index)                   // recul + flash de bouche
  reload(duration)              // animation de rechargement de `duration` secondes
  setGrapple(state)             // 'idle' | 'shoot' | 'attached' | 'retract'
  update(dt, s)                 // s = { lookDX, lookDY, speed /*0..1*/, grounded, landed /*impact ou 0*/, time, dead, ammoFrac, inkFrac }
}
```
Le jeu le rend dans une seconde passe (profondeur effacée) par-dessus le monde.

## Contrat UI (ui/ui.js + ui/ui.css)
Voir le brief de l'agent UI ; API résumée :
```js
export class UI {
  constructor(root, handlers)
  showScreen(name)  // 'title'|'solo'|'online'|'lobby'|'settings'|'controls'|'pause'|'results'|'loading'|'none'
  setSettings(s); setOnline(state); setLobby(l); showResults(r); setPointerHint(on)
  hud: { update(state), killfeed(e), hitmarker(kill), damage(angle), toast(text,ms), scoreboard(show,rows), death(info|null) }
}
```

## Réseau (core/net.js) — résumé
Présence ≈30 Hz par joueur : état compact, derniers tirs (séquencés), dernières morts. Dégâts décidés par la victime. L'hôte (le plus ancien) simule les bots et publie leur état. Hors ligne : rien de tout ça.

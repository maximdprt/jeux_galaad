# Architecture — GRAVIPOULPE : Guerre d'encre (façon Splatoon)

Lis d'abord `GAME_BIBLE.md`. Ce fichier fixe les contrats entre modules. **Ne modifie que les fichiers qui te sont attribués.** Vite 8 : lance ton serveur de test avec `npx vite --port <port> --strictPort --bypass-lock` et ne tue que ton PID.

## Fichiers et propriétaires
```
src/main.js, src/game.js           orchestrateur (boucle, match, équipes, dégâts, glue)
src/config.js                      TUNE, FLAGS, DEBUG, URLP                  (orchestrateur)
src/util/*, src/render/*           maths, textures, shaders, post            (orchestrateur)
src/world/environment.js, decor.js ciel, lumière, décor                      (orchestrateur)
src/world/planet.js, arena.js      planètes, gravité, raycast, collisions    (orchestrateur)
src/world/paint.js                 peinture des planètes                     (orchestrateur)
src/world/maps.js                  cartes symétriques à deux bases           (orchestrateur)
src/game/body.js                   physique du poulpe (+ nage)               (orchestrateur)
src/game/combatant.js              un participant                            (orchestrateur)
src/game/weapons.js                armes, projectiles, peinture à l'impact   (orchestrateur)
src/game/camera3p.js               caméra 3e personne                        (orchestrateur)
src/game/rope.js                   tentacule-grappin dans le monde           (orchestrateur)
src/game/octopusModel.js           modèle du poulpe (forme nage, armes)      (agent modèle)
src/game/weaponMeshes.js           Gicleur, Rouleau, Harpon-charge, bombe    (agent modèle)
src/game/bot.js                    IA Guerre de territoire                   (agent bots)
src/core/audio.js                  sons et musique                           (agent audio)
src/core/net.js                    multijoueur                               (agent réseau)
src/ui/ui.js, src/ui/ui.css        menus + HUD                               (agent UI)
src/fx/particles.js, input.js      effets, entrées                           (orchestrateur)
```

## Repères
- Poulpe : collider sphère r = 0.55, `body.up` = opposé de la gravité dominante. Marche 9 u/s, nage 16 u/s.
- Équipes : `team` = 1 ou 2. `game.teamColors = ['#..', '#..']` (index 0 → équipe 1). `TEAM_NONE = 0`.
- Armes principales : 0 Gicleur, 1 Rouleau, 2 Harpon-charge. Secondaire : 3 Bombe. Spéciale : 4 Trou noir.

## Peinture (src/world/paint.js)
```js
export class Paint {
  constructor(arena)                 // lit planet.mesh de chaque planète
  setTeamColors(c1, c2)
  splat(point, radius, team)         // peint (sphère monde) ; renvoie la surface nouvellement gagnée par `team` (u²)
  teamAt(point, maxDist = 1.0)       // équipe de l'encre au point de surface le plus proche (0 si rien / trop loin)
  coverage()                         // { t1, t2 } fraction de la surface totale peinte par chaque équipe (0..1)
  planetCoverage()                   // [{ t1, t2 }] par planète
  randomSurfacePoint(rng, filterFn)  // { planet, point, normal, team } sur une planète au hasard (pondéré par l'aire)
  update()                           // envoie au GPU ce qui a changé
  reset()
}
```

## Combatant (src/game/combatant.js)
`id, name, color, team, kind ('local'|'bot'|'remote'), weaponType (0..2), alive, health, body, renderPos, look, eye, fwd, ink (0..1), special (0..1), swimming, rolling, charge (0..1), kills, deaths, paintPoints, protectT, respawnT, lastAttacker, model, rope`.

## Bot (src/game/bot.js)
```js
export class BotBrain {
  constructor(self, game, difficulty)   // 0 facile, 1 normal, 2 coriace
  reset()
  think(dt) -> { moveX, moveY, fwd, look, jumpPressed, jumpHeld, swimHeld, grapplePressed, grappleHeld,
                 fireHeld, firePressed, bombPressed, specialPressed }
}
```
`game` expose : `arena`, `paint`, `combatants`, `time`, `teamColors`, `basePads[team]`.

## Modèle du poulpe (src/game/octopusModel.js)
```js
new OctopusModel(color, name, weaponType)
update(dt, pos, up, look, { grounded, speed, ground, swimming, rolling, charge })
setColor(hex); setWeaponType(i); setHealth(f); hit(); fire(); land(impact); jump(); die(); revive(); dispose()
```
Forme « nage » : le poulpe s'aplatit en flaque d'encre avec deux yeux qui dépassent, sillage d'ondulations.

## HUD / UI, réseau
Voir les briefs des agents UI et réseau.

# Refonte « arènes sous pression » : contrat commun

Lis ce fichier en entier, puis `REPRISE.md`, `Claude-Eau/PROMPT.md` (vision de l'auteur : c'est la référence de design, il l'a validée) et `qa/QA.md`.
Images cibles à REGARDER : `Claude-Eau/Aquarium.png` (arènes), `Claude-Eau/Prise.png` (tenue d'arme), `Claude-Eau/Tirs.jpg`, `Claude-Eau/Arsenal.jpg`, `References/`, `Claude-Eau/Shift/`.
État actuel photographié : `/home/claude/gp/Gravipoulpe-Claude-Opus/Jeu/qa/runs/revue/avant-*.jpg`.

## Règles pour tous
- Travaille UNIQUEMENT dans ton worktree `/home/claude/wt/<ton nom>` (branche `revue/<ton nom>`). Commits fréquents : `git -c user.email=a@a -c user.name=claude commit`. Jamais de push, jamais de checkout d'une autre branche.
- Tu possèdes les fichiers listés ci-dessous. Hors de ta liste : seulement un ajout minimal de quelques lignes (crochet), signalé dans ton rapport. Les branches seront fusionnées par le chef.
- Machine à 2 cœurs SANS GPU, 7 Go de RAM, partagée. TOUTE commande qui lance Chrome ou Blender passe par `qa/verrou.sh <commande>` (file d'attente) ; termine chaque lancement en moins de 4 min. Rends quelques images choisies, pas des parties entières. Ne mesure jamais les FPS : mesure appels de rendu et triangles.
- Construire : `npm run build`. Voir : `qa/verrou.sh node qa/revue.mjs qa/runs/revue/<nom> <menu|cartes|fps|poulpes>` puis `python3 -I qa/planche.py dossier sortie.jpg colonnes largeur "motif*"`, et REGARDE la planche avec Read. Compare à la cible, corrige, recommence : au moins 3 passes visuelles. « Ça compile » n'est pas une preuve.
- Budget de rendu en 5v5 : ≤ 160 appels, ≤ 750 k triangles, aucune allocation dans la boucle chaude, aucune lumière dynamique par tir, transparences superposées limitées. Pas de fichier téléchargé, pas d'asset ni son copié d'un jeu existant.
- Garde les IDs d'armes (MAIN_WEAPONS), les 3 modes, 3 vies / 100 éliminations / 100 s, 5v5, le LAN et le P2P. Ne change pas ces règles.
- Code lisible, noms clairs, commentaires seulement quand la raison n'est pas évidente. Textes du jeu en français correct.
- `atelier/`, `Atelier-Eau/`, `Claude-Eau/`, `References/` sont les originaux de l'auteur : lecture seule. Nouveaux modèles : script Blender dans `scripts/blender/`, export dans `src/models/web/`.
- Blender 5.3 est disponible en module Python : `qa/verrou.sh python3 mon_script.py` avec `import bpy` (pas d'Eevee sans GPU ; aperçu avec le jeu ou three.js).

## Qui possède quoi
| Agent | Fichiers | Mission |
|---|---|---|
| arenes | src/world/courts.js, src/game/courtBot.js (`prepareNavigation` seulement), qa/courts.mjs | architecture et volumes des 3 arènes + collisions + navigation |
| eau | src/world/aquarium.js, courtPaint.js, floorBake.js, floor.worker.js, reef.js, environment.js, src/render/* | sol de verre sur aquarium, ciel et lointain, lumière, étalonnage |
| poulpes | src/game/octopusModel.js, src/game/poulpe.js (nouveau, reprend `swimmer` de fleet.js), rope.js | animation des 5 héros, prise d'arme à deux tentacules, KO, retour |
| armes | src/game/viewmodel.js, fleet.js (`marine`), relics.js, scripts/blender/* | vue FPS à deux tentacules, modèles d'armes, réservoir, recul |
| tirs | src/game/weapons.js, src/fx/*, src/core/audio.js | projectiles d'eau en volume, impacts, sons |
| gameplay | src/game.js, body.js, combatant.js, crew.js, moves.js (nouveau), config.js, input.js, net.js, pvp.js, courtBot.js (`BotBrain`) | 15 mouvements Shift, fin de l'encre et de la nage, pression d'eau, séries, bots, réseau |
| interface | src/ui/* | menus et HUD d'après la planche Claude Design |

## Interfaces entre modules (à respecter à la lettre)
**`src/game/moves.js`** (gameplay) : `export const MOVES = [[A,B,C] pour Volt, Perle, Atlas, Nimbus, Raja]`, chaque entrée `{ id:'volt-a', name:'Double vrille', desc, cooldown, charges, duration }`. `export function moveOf(hero, variant)`.
- Choix du joueur : `game.settings.moves = [0,0,0,0,0]` (variante par héros), UI → `handlers.onSelectMove(hero, variant)`.
- Touche : Shift → `input.movePressed` / `moveHeld`. Le dash universel E disparaît ; E et clic droit = grappin.

**État d'un combattant** (gameplay écrit ; modèles, HUD et réseau lisent) :
- `c.move = { id:string|null, t:0..1 progression, dir:Vector3 unitaire monde, side:-1|0|1, phase:0|1 }` ; `id===null` hors mouvement.
- `c.moveCharges`, `c.moveMax`, `c.moveCd` (s restantes), `c.moveCdMax`.
- `c.pressure` 0..1 remplace `c.ink` (garde un accesseur `ink` pour compatibilité). `c.streak` éliminations sans mourir.
- Plus de `swimming` / `squid` / peinture dans le jeu.

**Modèle 3e personne** : `model.update(dt,pos,up,look,{ grounded, speed, vel, hook, charge, ground, move:c.move, protect, aiming })` ; `model.fire(weaponType)` à chaque tir ; `model.die(dirMonde)` ; `model.revive()` ; `model.hit()` ; `model.muzzleWorld(out, main=0|1)` renvoie la bouche du canon en coordonnées monde.
**Vue FPS** : `viewmodel.update(dt,{… existant, move:c.move, pressure })`, `viewmodel.fire()`, `viewmodel.muzzleWorld(camera, out, main)`.
**Repères d'arme** : chaque arme renvoyée par `marine()`/`relic()` porte `userData.gripRear`, `gripFront`, `muzzle` (Object3D), et `muzzles:[m0,m1]` pour Dauphins ; `userData.setPressure(0..1)` fait baisser l'eau du réservoir.
**Effets** (`game.fx`, possédé par tirs) : `fx.muzzle(pos,dir,color,type)`, `fx.impact(pos,normal,color,type)`, `fx.hitBody(pos,dir,color)`, `fx.ko(pos,up,color)`, `fx.move(id,phase,pos,dir,color)`, `fx.spawn(pos,up,color)`, `fx.land(pos,up,k)`. Garder `splash/cloud/explosion/sparkle/bubblesAt` existants.
**Sons** : `audio.play('streak3'|'streak5'|'streak8'|'move-<id>'|'moveReady'|'pressureEmpty'|'pressureFull'|'ko', {position})`. Un nom inconnu doit être ignoré sans erreur.
**HUD** `ui.hud.update({... existant, pressure, pressureLow, move:{ name, id, charges, max, cd, cdMax }, streak })`, `ui.hud.streak(n, nom)` pour les badges Courant (3), Déferlante (5), Léviathan (8), `ui.hud.confirmKill(nom, couleur)`.
**Arène** : mêmes méthodes (`raycast`, `resolveSphere`, `lineOfSight`, `pickSpawn`, `padAt`, `gravityAt`, `nav`). Export `HALF_X`, `HALF_Z`. L'agent « arenes » ajoute `arena.glassAreas = [{ x, z, w, d }]` (zones de sol vitrées, rectangles alignés, le reste est de la dalle claire) que l'agent « eau » lit pour poser verre et aquarium ; valeur de repli si absente : tout le sol.

Tant qu'un module voisin n'est pas prêt, code avec repli (`?.`, valeur par défaut) pour que ta branche tourne seule.

## Rapport final
Première ligne RÉUSSI, PARTIEL ou BLOQUÉ. Puis : ce qui est fait, ce qui ne l'est pas, crochets posés hors de tes fichiers, tests lancés avec résultat réel, chemins de 1 à 3 planches avant/après, commit final. 60 lignes au plus.

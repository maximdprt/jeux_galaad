# QA GRAVIPOULPE — à lire par chaque agent

FPS 5 contre 5 sous-marin, three.js + Vite, tout le jeu tient dans `dist/index.html` (build autonome).
Répertoire : `/home/claude/gp/Gravipoulpe-Claude-Opus/Jeu`. Réponds en français.

## Lancer
- Construire : `npm run build` (≈ 1 s). Signe que c'est prêt : `✓ built`.
- Chrome : toujours `CHROME_PATH=/usr/bin/google-chrome` devant les commandes `qa/tools/*`.
- Le jeu en match directement : `dist/index.html?qa&autostart&quality=low`
  (`?qa` installe `window.__QA__` et `window.__game`, `autostart` lance un match contre 9 bots, `quality=low` allège le rendu).
- Autres paramètres utiles : `skins=all` (tous les skins), `map=0|1|2`, `ancien=1` (ancien arsenal).

## Commande qa-play exacte
```
CHROME_PATH=/usr/bin/google-chrome node qa/tools/qa-play.mjs --serve dist --entry "/index.html?qa&autostart&quality=low" \
  --viewport 640x360 --mode explore --duration 60 --seed 1 --keys "KeyW,KeyA,KeyS,KeyD,Space,KeyE,ShiftLeft" --out qa/runs/<nom>
```
Pour un scénario : `--scenario qa/scenarios/<nom>.json` (même `--serve`/`--entry`). Suite : `node qa/tools/qa-suite.mjs` (voir son en-tête).

## IMPORTANT : machine sans GPU
Le rendu est logiciel (swiftshader). Un FPS médian de 5 à 15 est NORMAL ici et n'est PAS un bug du jeu.
Ne signale pas « performance : FPS médian » ni les saccades. Pour la performance, mesure plutôt appels de rendu et triangles
(`qa/perf-arsenal.mjs`). Les images ne sont rendues qu'en `quality=low` pour garder le bot réactif.

## Touches
ZQSD/WASD courir, souris viser (verrouillage pointeur, absent en headless), clic gauche tirer, Espace sauter (double saut),
Maj surf, C plongée, Espace saut et ascension, clic droit balancier, E technique du pilote (`settings.techs`), Tab scores, Échap pause.
En headless on peut tirer via `window.__game.qaInput = { fireHeld: true }` dans un `eval` de scénario.

## Hook `window.__QA__`
- `state()` → `{ mode, match, screen, map, player:{x,y,h,hp,pressure,weapon,skin,kills,deaths,streak,move,charges,moveCd}, alive, over, score, rule, enemies, bots, nan, fps, errors }`
  `match` vaut `countdown|playing|results`. `nan: true` = position ou vie non finie (CRITIQUE). `errors` = erreurs internes du jeu.
- `seed(n)` remplace Math.random par un générateur à graine (appeler avant `start`).
- `set({ clé: valeur })` règle une constante de `TUNE` (src/config.js) en direct.
- `start({ mapIndex, rule, weapon, hero })` relance un match solo (rule 0 Survie, 1 Élimination, 2 Capture ; armes 0,1,2,5,6,7,8,9,10).
- `window.__game` donne tout le jeu (ex. `__game.local`, `__game.combatants`, `__game._endMatch(team,[a,b])`).

## Fonctions principales et preuve qu'elles marchent
1. Match 5v5 contre bots : `state().bots === 10`, `match` passe à `playing`, `enemies` diminue au fil des éliminations.
2. Déplacement, saut, technique E : `player.x/y/h` changent ; `player.move` porte l'identifiant (`tornade`…) pendant la technique.
3. Tir et pression : `player.pressure` baisse en tirant et remonte après 0,65 s de pause.
4. Trois modes et victoire : `over` devient vrai, écran `results`.
5. Skins d'armes : menu « Jouer contre des bots », rangée de skins sous les cartes ; `player.skin`.

## Tests existants (doivent rester verts)
`node --test qa/regles.test.mjs qa/arenes.test.mjs qa/mobilite.test.mjs` (sans navigateur), `node qa/mobilite.mjs` (gestes et techniques en jeu), `node qa/parties.mjs` (un match complet par mode), `node qa/arriere-plan.mjs` (P2P, onglet caché), `node qa/courts.mjs`, `node qa/crew.mjs`, `node qa/pvp.mjs`, `node qa/skins.mjs`, `node qa/lan.mjs`.

## Ne jamais toucher
- `dist/` à la main (toujours `npm run build`), `atelier/`, `docs/brief/`, `node_modules/`.
- `src/core/net.js` et `server.mjs` : le chef d'équipe y travaille (multijoueur). Signale, ne modifie pas.
- Pas de changement de design (règles, armes, équilibrage, style) sans accord : propose-le.

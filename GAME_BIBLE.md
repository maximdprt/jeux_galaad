# GAME_BIBLE.md — GRAVIPOULPE : Arène d'encre

Tout agent lit ce fichier avant de travailler sur le jeu. On le met à jour à chaque décision.

## 1. En une phrase
GRAVIPOULPE est un FPS multijoueur où des poulpes armés d'encre s'affrontent sur de petites planètes qui ont chacune leur propre gravité. Ils sautent d'un astre à l'autre, se balancent au bout d'un tentacule et se propulsent à l'encre. Style : « abysses bioluminescentes », toon doux et mouillé.

Thème de la jam : **Gravité + Poulpe**.
- Gravité : chaque planète tire vers son centre, et le « bas » bascule quand on change d'astre. Les tirs aussi sont attirés : une bombe d'encre peut faire le tour d'une planète. Le « trou noir de poche » aspire joueurs et projectiles. Sur la carte « Le Siphon », un trou noir central attire tout.
- Poulpe : les joueurs sont des poulpes qui marchent sur leurs tentacules, lancent un tentacule-grappin et crachent de l'encre pour foncer (dash). Les armes tirent de l'encre.

## 2. La boucle fun (le plus important)
- Toutes les 5 à 15 secondes : **repérer un poulpe au-dessus de l'horizon courbe, sauter, la gravité bascule, le cribler d'encre en plein vol, finir au harpon ou à la bombe qui contourne la planète**.
- Ce qui la rend satisfaisante : le basculement de caméra quand la gravité change, les trajectoires courbes, le « tic » du hitmarker, l'éclaboussure d'encre à l'élimination, la vitesse du grappin.
- Ce qui la rend plus riche : le choix d'arme selon la distance, le trou noir de poche qui aspire les ennemis, les perles de soin, le trou noir de la dernière carte.
- Références : Quake / Titanfall (mobilité), Super Mario Galaxy (petites planètes), Splatoon (encre, ton mignon).

## 3. Contrôles
| Touche / geste | Action | Sensation voulue |
|---|---|---|
| ZQSD / WASD | Se déplacer | Vif, la planète tourne sous les pieds |
| Souris | Viser (pointer lock) | Précis, la vue suit le « bas » sans à-coups |
| Clic gauche | Tirer | Recul léger, éclaboussure, hitmarker |
| Clic droit / E (maintenu) | Tentacule-grappin vers une surface ou une anémone | Traction puissante, balancier |
| Maj | Jet d'encre (dash) | Poussée nette, nuage noir |
| Espace | Sauter (coyote time, buffer) | |
| Q / G | Lancer le trou noir de poche | Aspiration puis implosion |
| 1 2 3 / molette | Changer d'arme | |
| R | Recharger | |
| Tab | Tableau des scores | |
| Échap | Menu | |

## 4. Armes
| Arme | Tir | Dégâts | Particularité |
|---|---|---|---|
| Gicleur | Rafale 10/s, 32 par chargeur | 9 | Projectiles rapides, peu de chute |
| Bombe d'encre | 1 toutes les 0,75 s, 4 par chargeur | 70 de zone | Très sensible à la gravité, rebondit, recul (rocket jump) |
| Harpon | 1 par 1,1 s, 5 par chargeur | 70 | Très rapide, presque droit |
| Trou noir de poche | Recharge 14 s | 55 à l'implosion | Aspire tout pendant 3 s |

## 5. Règles et chiffres
- Vie 100, régénération après 6 s sans dégâts (8 PV/s). Perles de soin : +40.
- Match « Mêlée d'encre » (chacun pour soi) : premier à 15 éliminations ou 6 minutes.
- Réapparition après 3 s, au point le plus éloigné des ennemis, protection 1,5 s.
- Constantes de mouvement : voir `src/config.js` (`TUNE`), réglables avec `?debug=1`.

## 6. Multijoueur
- En ligne via la capacité `room` de la page publiée : salons nommés par un code de 4 lettres.
- Chaque joueur publie dans sa présence (≈30 Hz) son état, ses derniers tirs et ses dernières morts.
- Les dégâts sont décidés par la victime (chacun simule tous les projectiles et ne s'applique que ses propres dégâts). L'hôte (premier arrivé) simule les bots et décide de leurs dégâts.
- Hors ligne ou sans accès aux salons : partie contre des bots, sans rien changer.
- En local pour tester : deux onglets du même serveur se voient grâce à BroadcastChannel (`?net=local`).

## 7. Hors sujet pour l'instant
- Modes par équipes, classement en ligne, personnalisation des poulpes, éditeur de cartes, campagne solo.

## 8. Plateforme et technique
- three.js (WebGL2), Vite, build en un seul fichier HTML (vite-plugin-singlefile). Assets 100 % procéduraux, audio WebAudio.
- `npm run dev` pour jouer, `npm run build` pour `dist/index.html`, `npm run qa` pour les vérifications automatiques (Playwright + Chrome headless, captures dans `qa/captures/`).

## 9. Corrections récurrentes
(vide pour l'instant)

## 10. Journal des décisions
| Date | Décision | Pourquoi |
|---|---|---|
| 2026-12-19 | Platformer abandonné au profit d'un FPS multijoueur | Demande de l'utilisateur |
| 2026-12-19 | Projectiles physiques soumis à la gravité des planètes, pas de hitscan | Le thème gravité doit toucher le tir |
| 2026-12-19 | Multi par présence de la capacité room, dégâts décidés par la victime | Pas de serveur dédié possible ; les événements sont réservés aux éditeurs |
| 2026-12-19 | Codex indisponible : assets générés en code | Jeu autonome, aucun fichier à télécharger |

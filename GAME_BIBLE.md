# GAME_BIBLE.md : GRAVIPOULPE

Tout agent lit ce fichier avant de travailler. On le met à jour à chaque décision.
Brief complet du propriétaire : `Claude-Eau/PROMPT.md`. Maquette validée : `docs/design/`.

## 1. En une phrase
FPS d'arène 5 contre 5 où des poulpes se battent au jet d'eau sous pression, au-dessus d'aquariums géants. Thème de la jam : gravité et poulpe.

## 2. La boucle fun
Repérer → mouiller sa piste → surfer dessus → tirer juste → grimper, se balancer ou lancer sa technique pour s'échapper. Une série de 3, 5 ou 8 éliminations (Courant, Déferlante, Léviathan) se voit et s'entend, sans bonus de puissance.

## 3. Contrôles
ZQSD ou WASD, souris, clic gauche tirer, Maj surf, C nuage d'encre, F capacité de l'arme, V signaler, Espace saut, double saut et ascension, clic droit balancier, E technique, Tab scores, Échap pause. Surf, encre, saut, technique, capacité et signal se remappent.

## 4. Pilotes et mouvements (src/game/moves.js)
| Pilote | Atout | A | B | C |
|---|---|---|---|---|
| Volt | recharge 15 % plus vite | Double vrille | Ricochet | Slalom |
| Perle | soin double hors combat | Ressac | Cloche | Sillage |
| Atlas | insensible aux poussées | Bélier | Ancre | Treuil |
| Nimbus | troisième saut | Alizé | Ascenseur | Planeur |
| Raja | 35 % de pression par élimination | Orbite | Pas royal | Paroi |

## 5. Règles
Duel : un contre un, 10 éliminations (`DUEL` dans `src/game/pvp.js`). Compétitif : `src/game/rang.js`, rotation de deux heures, cinq rangs de 100 points, niveau des bots lié au rang, aucun serveur. Équipes de bots en miroir : mêmes cinq armes et mêmes cinq pilotes des deux côtés. Mesure : `node qa/equilibre.mjs`.
Survie : 3 vies chacun. Élimination : 100 par équipe. Capture : tenir le centre 100 s cumulées, sans adversaire dedans. Neuf armes ouvertes à tous, skins purement visuels et libres.

## 6. Arènes (src/world/plans.js)
Sous un dôme de verre au fond de l'océan : Quai Azur (pierre claire, or, turquoise), Docks Corail (béton rosé, acier vert, grues jaunes), Prisme Abyssal (pierre violette, cristaux, faible gravité au centre). 96 × 116, symétriques, passerelles à 4 m et balcons à 8 m accessibles à pied, sol vitré sur l'aquarium.

## 7. Multijoueur
Salon par code, en ligne (WebRTC) ou en LAN. L'hôte simule les bots et garde toujours 5 contre 5, même quand quelqu'un arrive ou part. Si l'hôte part, un autre joueur reprend.

## 8. Direction artistique
Charte « Marée » (`src/ui/maree.css`, planche Claude Design « Gravipoulpe, nouvel ATH ») : grands aplats marine, orange et bleu découpés par des vagues, panneaux blancs ou marine, jaune pour la sélection et la technique prête, orange pour l'action, cyan pour la pression. Police Fredoka. Aucun verre flou, dégradé décoratif ni emoji. Rouge réservé à la vie basse.

Mobilité (validée par Maxim le 22/12, brief « Gravipoulpe — Mobilité »)
- Zones mouillées : `src/world/wet.js`, un champ 3D (une case tous les 50 cm, un canal par équipe) lu à la fois par le jeu et par les matériaux (`src/render/wet.js`). Ce qu'on voit est ce sur quoi on glisse. La dernière eau gagne, 8 s, puis elle sèche. L'eau ne fait pas de dégâts et ne compte pas au score
- Gestes de tous, dans `src/game/body.js` : surf +40 % avec 0,25 s de grâce, recharge x3 en surfant, nuage d'encre (`ENCRE` dans `moves.js`, vue coupée par `Atouts.voile` : bots, étiquettes, minicarte), ascension 6,4 m/s et passage du rebord, balancier (corde tendue, 4 s au plus). L'eau adverse coupe le surf et ralentit de 28 %
- Techniques E, dans `src/game/moves.js` : Volt Demi-tour 3 s ou Tornade 8 s, Perle Déferlante 16 s (10 m à 10,5 m/s, ni dégât ni passager) ou Tunnel d'eau 12 s, Atlas Plongeon météore 8 s ou Rebond hydraulique 6 s, Nimbus Propulsion dorsale 6 s, Raja Ventouses 5 s. Une technique impossible est refusée avec la raison et garde sa charge
- Capacités d'arme (F), même fichier (`ATOUTS`), jouées par un second `Mover` (`body.atout`) ; leurs effets dans le monde sont dans `src/game/atouts.js`, leur dessin dans `src/fx/atouts.js`
- Zones de touche (`src/game/hitbox.js`) : tête et corps en ellipsoïdes portés par les os, huit bras en capsules, lus sur le squelette affiché. Un tir touche ce qu'on voit, dans tous les mouvements
- Sensibilité (`Game.sensibilite`) : radians par point de souris, constante ; vérifiée par `qa/camera.mjs`
- Orque Turbo : `Game._rafale` (charge puis rafale), tuyau `src/fx/tuyau.js`, vérifiée par `qa/orque.mjs`. Bestiaire d'eau des capacités : `src/fx/betes.js`
- Machine (`src/render/profil.js`) : au premier chargement, le jeu mesure la durée d'une image et choisit le profil complet ou léger, puis la finesse ; `Finesse` l'ajuste en partie. Tous les shaders sont compilés derrière l'écran de chargement (`Game._prechauffe`)
- Liaisons (`Lien` dans `src/core/net.js`) : seules les nouveautés circulent, rien tant qu'une liaison est engorgée ; l'affichage des autres se décale selon la gigue. Débit mesuré par `qa/debit.mjs [joueurs] [Ko/s]`
- Saut mural pour tous : `Body._sautMural`, trois de suite au plus, puis il faut toucher le sol
- Tunnel : sortie dans son eau, à 10 m au plus, un étage d'écart au plus, dégagée, jamais dans la base adverse
- Réseau : protocole 3. L'eau n'est pas envoyée, chacun la recalcule depuis les mêmes tirs ; elle sèche en 8 s, donc un écart ne dure pas
- Les anciennes variantes de Maj ne se jouent plus, le choix enregistré (`settings.moves`) est conservé à part de `settings.techs`

Effets : chaque arme a sa couleur (src/fx/palette.js), départ et impact viennent de l'atlas `src/fx/effets.webp` (scripts/atlas-effets.py), la couleur d'équipe reste sur l'anneau d'impact et sur tout tir adverse. Chaque mouvement Maj laisse un ruban à la couleur du pilote, chaque passif a son signe (éclairs, croix, hexagones, anneaux, gouttes).

## 9. Budget
160 appels de rendu et 750 000 triangles au plus par image. Vérifier avec `qa/revue.mjs`. Suite complète : `sh qa/tout.sh`.

## 10. Journal des décisions
| Date | Décision | Pourquoi |
|---|---|---|
| 2026-12-19 | Refonte façon Splatoon (3e personne, peinture, nage, équipes) | Demande de l'utilisateur |
| 2026-12-19 | FPS archivé dans `archive/fps-arene` | Ne jamais tout jeter |
| 2026-12-19 | Peinture par sommet plutôt que textures UV | Pas de distorsion aux pôles, couverture facile à compter |
- 2026-12-22 : revue complète. Arènes, eau, animations, armes, tirs, interface et mouvements refaits ; 5 contre 5 tenu en ligne ; effets bornés près des yeux.
- 2026-12-27 : Éclipse, Résonance, Anguille et Homard retirés ; Marteau, Huître, Méduse et Nautile les remplacent. Armes à l'échelle réelle, lunette sur l'Espadon, minicarte.
- 2026-12-27 : en ligne, le tireur décide de ses touches et les envoie (`ht`, protocole 6). Avant, la machine de la victime rejouait le tir : 7 touches sur 74 passaient avec 40 à 90 ms de latence. Contrôle : `node qa/degats.mjs`.
- 2026-12-27 : dégâts exacts. Les coefficients cachés (×0,64 ou ×0,81 selon le mode, −18 % pour Atlas) ont disparu : 100 PV pour tous, tête et corps séparés (`TETE`), l'Espadon ne tue d'un coup qu'à la tête. Contrôle : `qa/tirs-regles.mjs`, 60 cas.
- 2026-12-27 : une capacité par arme, saut mural, kill cam (`src/game/killcam.js` rejoue les deux dernières secondes vues par le tueur), une élimination par arme (`KO_STYLE`), tête du poulpe animée à part (os `Tete` ajouté au chargement), peinture d'équipe dans les réservoirs et sur l'arme. Protocole 7.
- 2026-12-27 : la plongée est retirée. Maxim a choisi le nuage d'encre parmi trois propositions (camouflage, boule, encre). La recharge x3 passe au surf. Les départs de capacités voyagent comme des tirs (`reportShot`, charge ≤ −100), protocole 8.
- 2026-12-27 : lot A des prises Match. Déferlante, Tunnel, Plongée, Tornade et Météore dessinés par des nappes d'eau continues (`NAPPE` dans `src/fx/eau.js`, un seul appel de rendu), à la couleur de l'équipe. Le lot B attend le choix de Maxim. Contrôle : `node qa/techniques.mjs`.
- 2026-12-22 : « Atlas visuel » du propriétaire appliqué (dômes sous-marins, faune, tirs, sillages, passifs, attitudes). Collisions, trajets et réglages d'armes inchangés.

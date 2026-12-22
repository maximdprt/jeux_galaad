# GAME_BIBLE.md : GRAVIPOULPE

Tout agent lit ce fichier avant de travailler. On le met à jour à chaque décision.
Brief complet du propriétaire : `Claude-Eau/PROMPT.md`. Maquette validée : `docs/design/`.

## 1. En une phrase
FPS d'arène 5 contre 5 où des poulpes se battent au jet d'eau sous pression, au-dessus d'aquariums géants. Thème de la jam : gravité et poulpe.

## 2. La boucle fun
Repérer → bouger avec son mouvement Maj → tirer juste → s'échapper au grappin ou prendre la hauteur. Une série de 3, 5 ou 8 éliminations (Courant, Déferlante, Léviathan) se voit et s'entend, sans bonus de puissance.

## 3. Contrôles
ZQSD ou WASD, souris, clic gauche tirer, Maj mouvement, Espace saut puis double saut, E ou clic droit grappin, F signaler, Tab scores, Échap pause. Pas de nage, pas de peinture, pas de bombe.

## 4. Pilotes et mouvements (src/game/moves.js)
| Pilote | Atout | A | B | C |
|---|---|---|---|---|
| Volt | recharge 15 % plus vite | Double vrille | Ricochet | Slalom |
| Perle | soin double hors combat | Ressac | Cloche | Sillage |
| Atlas | 18 % de dégâts en moins | Bélier | Ancre | Treuil |
| Nimbus | troisième saut | Alizé | Ascenseur | Planeur |
| Raja | 35 % de pression par élimination | Orbite | Pas royal | Paroi |

## 5. Règles
Survie : 3 vies chacun. Élimination : 100 par équipe. Capture : tenir le centre 100 s cumulées, sans adversaire dedans. Neuf armes ouvertes à tous, skins purement visuels et libres.

## 6. Arènes (src/world/plans.js)
Sous un dôme de verre au fond de l'océan : Quai Azur (pierre claire, or, turquoise), Docks Corail (béton rosé, acier vert, grues jaunes), Prisme Abyssal (pierre violette, cristaux, faible gravité au centre). 96 × 116, symétriques, passerelles à 4 m et balcons à 8 m accessibles à pied, sol vitré sur l'aquarium.

## 7. Multijoueur
Salon par code, en ligne (WebRTC) ou en LAN. L'hôte simule les bots et garde toujours 5 contre 5, même quand quelqu'un arrive ou part. Si l'hôte part, un autre joueur reprend.

## 8. Direction artistique
Panneaux crème, texte marine, orange pour soi, turquoise pour la sélection, cyan pour l'eau. Police Fredoka. Aucun verre flou, dégradé décoratif ni emoji. Rouge réservé à la vie basse.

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
- 2026-12-22 : « Atlas visuel » du propriétaire appliqué (dômes sous-marins, faune, tirs, sillages, passifs, attitudes). Collisions, trajets et réglages d'armes inchangés.

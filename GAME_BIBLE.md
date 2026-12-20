# GAME_BIBLE.md — GRAVIPOULPE : Guerre d'encre

Tout agent lit ce fichier avant de travailler. On le met à jour à chaque décision.
(L'ancienne version FPS « Arène d'encre » est archivée dans la branche git `archive/fps-arene`.)

## 1. En une phrase
GRAVIPOULPE est un jeu de tir en équipe à la 3e personne, façon Splatoon, où deux équipes de quatre poulpes recouvrent d'encre de petites planètes qui ont chacune leur gravité. Au bout de 3 minutes, l'équipe qui a peint le plus de surface gagne. Style : abysses bioluminescentes, toon doux et mouillé, encres néon.

Thème de la jam : **Gravité + Poulpe**.
- Gravité : chaque planète tire vers son centre, le « bas » bascule quand on change d'astre. Les tirs d'encre retombent sur les planètes, les bombes contournent les astres. La super-attaque crée un trou noir qui aspire les ennemis puis éclabousse tout. Des rampes de lancement propulsent d'une planète à l'autre.
- Poulpe : on plonge et on nage dans sa propre encre, on lance un tentacule-grappin, on gicle de l'encre.

## 2. La boucle fun
- Toutes les 5 à 15 s : **peindre en courant → plonger dans son encre pour filer et recharger → bondir hors de l'encre vers une planète voisine → éclabousser l'ennemi qui peint chez toi**.
- Satisfaction : la surface qui change de couleur sous tes tirs, la vitesse de nage, le « plouf » en sortant de l'encre, le compteur de chaque planète qui bascule à ta couleur, l'élimination en éclaboussure.
- Ce qui change de Splatoon (mécaniques à nous) : planètes sphériques à gravité propre (on peut faire le tour d'un astre), tentacule-grappin pour se balancer entre les planètes, rampes de lancement gravitationnelles, super-attaque « Trou noir » qui aspire, compteur de contrôle par planète.

## 3. Contrôles
| Touche | Action |
|---|---|
| ZQSD / WASD | Se déplacer (en marchant ou en nageant) |
| Souris | Caméra 3e personne (pointer lock) |
| Clic gauche | Tirer / rouler / charger selon l'arme |
| Maj (maintenu) | Plonger et nager dans son encre (recharge l'encre, plus rapide, discret) |
| Espace | Sauter (depuis l'encre : grand bond) |
| Clic droit / E (maintenu) | Tentacule-grappin |
| Q | Bombe d'encre (coûte 55 % du réservoir) |
| F | Super-attaque Trou noir (quand la jauge est pleine) |
| Tab | Carte des planètes et scores |
| Échap | Menu |

## 4. Armes principales (choix avant la partie)
| Arme | Style | Détails |
|---|---|---|
| Gicleur | automatique, polyvalent | 8 tirs/s, gouttes qui retombent, 3 tirs pour éliminer |
| Rouleau | peindre vite, écraser | Maintenir au sol : roule et peint une large bande, écrase les ennemis touchés. Clic bref : jet d'encre en éventail |
| Harpon-charge | longue portée | Maintenir pour charger, relâcher : trait d'encre qui peint une ligne au sol ; chargé à fond, élimine d'un coup |

## 5. Règles
- Match « Guerre de territoire » : 4 contre 4 (le joueur et 3 bots alliés contre 4 bots, ou des joueurs en ligne), 3 minutes. Résultat : pourcentage de surface peinte par équipe.
- Vie 100. Encre ennemie sous les pieds : ralentit et blesse doucement (jusqu'à 40 PV). Régénération rapide en nageant dans son encre.
- Réapparition à la base de l'équipe après 4 s, protection 2 s. La base a une rampe de lancement.
- Réservoir d'encre : tirer en consomme, nager dans son encre recharge vite, marcher recharge lentement.
- Jauge de super-attaque : se remplit en peignant (et en éliminant).

## 6. Multijoueur
- En ligne via la capacité `room` de la page publiée : salons par code. Équipes réparties automatiquement, bots pour compléter à 4 contre 4.
- Chacun simule tous les tirs (donc la peinture) ; les dégâts sont décidés par la victime ; l'hôte simule les bots et annonce le résultat final.

## 7. Hors sujet pour l'instant
- Modes autres que Guerre de territoire, personnalisation, progression, classement en ligne.

## 8. Technique
- three.js, Vite, build en un seul fichier HTML. Assets 100 % procéduraux. Peinture : couleur par sommet sur les planètes (attribut `aPaint`), bords nets par bruit dans le shader.
- `npm run dev`, `npm run build`, `npm run qa`.

## 9. Corrections récurrentes
(vide)

## 10. Journal des décisions
| Date | Décision | Pourquoi |
|---|---|---|
| 2026-12-19 | Refonte façon Splatoon (3e personne, peinture, nage, équipes) | Demande de l'utilisateur |
| 2026-12-19 | FPS archivé dans `archive/fps-arene` | Ne jamais tout jeter |
| 2026-12-19 | Peinture par sommet plutôt que textures UV | Pas de distorsion aux pôles, couverture facile à compter |

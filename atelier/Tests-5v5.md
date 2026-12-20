# Gravipoulpe — essai sur le PC de jeu

## Conditions

Chrome visible en mode kiosque sur la dalle principale 2 560 × 1 600 à 240 Hz. La fenêtre couvre 1 707 × 1 067 pixels CSS à 150 %. Chrome a utilisé Intel Graphics via Direct3D 11. La RTX 5070 Ti et la sortie 4K n'ont pas été mesurées.

La résolution 3D interne relevée en fin de chaque carte est de 1 821 × 1 138, avec le même plafond de pixels avant et après. Le HUD reste indépendant. Aucun réglage système ou pilote modifié.

Chaque partie Élimination oppose cinq joueurs à cinq autres en local. Le script contrôle le joueur au Requin, avec quatre bots alliés et cinq adversaires de difficulté normale. Il rapproche les équipes au centre toutes les quatre secondes, vise automatiquement et tire en se déplaçant latéralement. Les bots conservent leur IA. Le compteur « tirs » mesure les appels de lancement des deux camps, pas les impacts. Le son de Chrome est coupé.

Les intervalles entre rappels requestAnimationFrame sont mesurés après le décompte. Quatre secondes de mise en route puis trois vagues de quatre secondes par carte. Les FPS correspondent à la cadence de ces rappels. Le p99 indique le seuil sous lequel se situent 99 % des intervalles. Les pics de mise en route sont séparés. Le test ne mesure ni les images effectivement présentées par le moniteur ni la latence réseau. Le nombre de tirs et les positions changent entre deux passages.

## Résultats

La moyenne des trois cartes passe de **111,5 à 116,9 FPS**. Le nombre d'intervalles dépassant 33,4 ms descend de 18 à 11. Le plus long intervalle de la première vague sur Quai Azur passe de 96 à 54 ms. Le délai incluant le décompte y passe de 4 113 à 3 486 ms. La dernière version favorise un départ plus régulier. Elle n'a pas obtenu les meilleures moyennes de tous les essais. Sur Prisme Abyssal, le pire intervalle hors échauffement est passé de 35 à 38 ms.

| Passage | Arène | FPS | p99 en ms | Max en ms | > 33,4 ms | Max au départ en ms | Tirs joueur + bots |
|---|---|---:|---:|---:|---:|---:|---:|
| [Avant](avant-plein-ecran.json) | Quai Azur | 109.1 | 33.3 | 46 | 5 | 96 | 88 + 66 |
| [Avant](avant-plein-ecran.json) | Docks Corail | 114.2 | 33.3 | 46 | 9 | 42 | 84 + 71 |
| [Avant](avant-plein-ecran.json) | Prisme Abyssal | 111.1 | 29.2 | 35 | 4 | 46 | 84 + 88 |
| [Optimisé](apres-plein-ecran.json) | Quai Azur | 119 | 29.2 | 38 | 2 | 104 | 85 + 56 |
| [Optimisé](apres-plein-ecran.json) | Docks Corail | 124.2 | 29.2 | 33 | 0 | 42 | 89 + 69 |
| [Optimisé](apres-plein-ecran.json) | Prisme Abyssal | 119.5 | 29.2 | 38 | 1 | 42 | 82 + 70 |
| [Inversé](final-plein-ecran.json) | Prisme Abyssal | 127.1 | 29.2 | 46 | 2 | 117 | 89 + 74 |
| [Inversé](final-plein-ecran.json) | Docks Corail | 124.5 | 29.2 | 42 | 3 | 37 | 98 + 51 |
| [Inversé](final-plein-ecran.json) | Quai Azur | 120.9 | 29.2 | 33 | 0 | 46 | 86 + 57 |
| [Version jouable](precharge-plein-ecran.json) | Quai Azur | 112.5 | 29.2 | 38 | 1 | 54 | 125 + 53 |
| [Version jouable](precharge-plein-ecran.json) | Docks Corail | 120.5 | 29.2 | 38 | 6 | 46 | 89 + 60 |
| [Version jouable](precharge-plein-ecran.json) | Prisme Abyssal | 117.6 | 29.2 | 38 | 4 | 46 | 84 + 80 |

La passe intermédiaire ajoute la préparation des shaders de scène et de l'arme, la navigation précalculée, les décisions échelonnées des bots et les changements de rendu. Le troisième passage prépare aussi le matériau des projectiles et inverse l'ordre des cartes. Le dernier ajoute un rendu invisible des deux niveaux de détail avant le décompte. Les différences entre les passes ne permettent pas d'isoler l'effet d'un seul changement.

## Dix missions et contre-vérifications par dix agents

| Mission | Résultat et décision |
|---|---|
| Combat | Correction des impulsions de caméra causées par les dashs des bots et des confirmations de touche sur cible protégée. |
| Perception des bots | Test logique avec une cible derrière les bots. Ils se retournent instantanément. Une vitesse de rotation plafonnée et des itinéraires au grappin seraient à tester. |
| Comparaison de jeux en ligne | Trois références documentées ci-dessous. |
| Modes de jeu | Correction du seuil de victoire après exactement 100 secondes de capture. Vérification du compteur à 30, 60, 90, 120 et 144 pas par seconde. |
| Rendu 3D | Le ciel passe après les surfaces opaques. Conservation des indices des lots compatibles pour éviter la duplication des sommets. |
| Lisibilité | Le Requin masque une partie du côté droit sur la capture. Tester un placement un peu plus bas et un repère d'équipe indépendant des couleurs des personnages. |
| Progression | Relecture des données avant sauvegarde pour réduire les écrasements entre onglets. Priorité au message de déblocage sur les séries. Des écritures exactement simultanées restent possibles. |
| Fiabilité des mesures | Contrôle du plein écran, remise à zéro de la résolution adaptative et ordre inversé. Deux essais partiels exclus car les dimensions de fenêtre étaient incorrectes. |
| Début de combat | Calcul de la grille avant la partie et préparation graphique avant les premiers tirs. Les 23 040 cellules des trois cartes sont comparées à la méthode précédente. |
| Menu solo | Les trois cartes tiennent sur une ligne à 1 280 × 800. Le test vérifie que le bouton de départ ne cache plus la difficulté. |

## Retours par carte

- **Quai Azur** — Les trois voies du centre se distinguent bien sur le plan. Renforcer le marquage des accès latéraux à l'étage.
- **Docks Corail** — Le pont surplombe la zone. Montrer clairement que seule la partie basse rapporte des points.
- **Prisme Abyssal** — Donner des motifs distincts aux anneaux de gravité et de capture.

## Comparaison de conception

Les jeux tiers n'ont pas été lancés. Les propositions suivantes viennent de leurs guides officiels et de la revue du jeu.

- **Orientation.** [Blizzard décrit le rôle des repères dans Overwatch 2](https://overwatch.blizzard.com/en-us/news/23785339/sozdanie-polej-boya-dlya-overwatch-2/). Sur Gravipoulpe, donner à chaque centre de carte un monument visible depuis les deux étages. Indiquer « Descends pour capturer » quand le joueur survole la zone au-dessus de la limite.
- **Coordination.** [Le guide de VALORANT présente les signalements](https://playvalorant.com/en-us/news/announcements/beginners-guide/). Tester un marqueur temporaire au viseur qui attire l'attention d'un allié proche sans détourner toute l'équipe.
- **Apprentissage.** [EA recommande les mannequins du stand de tir d'Apex Legends](https://help.ea.com/fr/articles/apex-legends/best-settings-pc/). Ajouter à l'arsenal un essai à 5, 15 et 30 m pour comparer les armes sans lancer une partie.

Pour reproduire les contrôles, exécuter `npm run qa` puis `node qa/fullscreen.mjs essai`. La seconde commande ouvre une fenêtre Chrome temporaire en plein écran pendant environ une minute. Ajouter `inverse` après le nom de l'essai pour inverser l'ordre.

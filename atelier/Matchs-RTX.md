# Gravipoulpe • trois matchs complets en plein écran

Chrome en mode kiosque, option --disable-features=SkiaGraphite demandée pour l’interface, profil de test temporaire, Intel(R) Core(TM) Ultra 7 255HX, NVIDIA RTX 5070 Ti via Direct3D 11. Écran 2 560 × 1 600 à 240 Hz. Démarrage en 1532 ms jusqu'au jeu initialisé. Les trois matchs s'enchaînent dans le même onglet. Seul le premier démarre avec un profil vierge.

## Survie 5 contre 5

| Carte | Durée (s) | Vies restantes | Tirs joueur + bots | FPS moyens | FPS combat | P99 (ms) | Max (ms) | Pauses > 33,4 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Quai Azur | 42.27 | 11 – 0 | 209 + 84 | 238.6 | 237.8 | 4.3 | 70.8 | 1 |
| Docks Corail | 29.05 | 11 – 0 | 121 + 108 | 239.3 | 239.3 | 4.3 | 12.5 | 0 |
| Prisme Abyssal | 33.29 | 8 – 0 | 206 + 139 | 239.5 | 239.4 | 4.3 | 20.8 | 0 |

Le joueur local automatisé utilise Volt et Requin, avec visée assistée par le test. Neuf bots jouent en difficulté normale. Aucun changement de dégâts, de vies ou de vitesse. Mesure entre le départ et le résultat. La colonne combat inclut les 400 ms suivant chaque tir, toutes équipes confondues. Les FPS correspondent aux intervalles entre rappels requestAnimationFrame de Chrome. Ils ne mesurent pas la latence de la souris ni le nombre exact d’images distinctes affichées par la dalle. Son coupé pendant le test. Les combats varient selon le déroulement du match.

## Démarrage et définition

| Carte | Lancement avec décompte (ms) | Max avant départ (ms) | FPS sur 600 premières images | Max sur 600 images (ms) | Tampon 3D | Échelle min. |
| --- | --- | --- | --- | --- | --- | --- |
| Quai Azur | 3471 | 387.5 | 239.2 | 8.4 | 1821 × 1138 | 1 |
| Docks Corail | 3448 | 495.9 | 239.2 | 8.4 | 1821 × 1138 | 1 |
| Prisme Abyssal | 3234 | 283.3 | 239.6 | 8.4 | 1821 × 1138 | 1 |

Le maximum avant le départ inclut la construction de la carte et la préparation graphique. L’échelle 1 correspond au plafond de pixels du jeu, inférieur à la définition native de la dalle. À 240 FPS, le budget par image est de 4,17 ms. Le P99 indique le temps sous lequel se situent 99 % des intervalles.

## Charge de la machine

| Carte | Échantillons | CPU moyen (%) | GPU moyen (%) | Pic GPU (%) | Pic VRAM (Mio) | Pic GPU (°C) |
| --- | --- | --- | --- | --- | --- | --- |
| Quai Azur | 22 | 18 | 27 | 31 | 513 | 63 |
| Docks Corail | 17 | 16 | 29 | 34 | 428 | 64 |
| Prisme Abyssal | 18 | 13 | 29 | 32 | 426 | 65 |

Relevés du système entier toutes les deux secondes, chargement de carte compris. Le CPU provient des compteurs de Node et le GPU de nvidia-smi. Les pics entre deux mesures peuvent passer inaperçus.

[Mesures brutes](Matchs-RTX.json) · [Premier passage avant le préchargement étendu](Matchs-initial.json) · [Avant la préparation de l’interface](Matchs-avant-HUD.json) · [Modèles du jeu](Modeles-RTX.jpg)

Pour reproduire sur cette machine, lancer `npm run bench:matches` puis `node qa/report.mjs`. Garder la fenêtre au premier plan.

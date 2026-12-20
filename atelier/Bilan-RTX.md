# Gravipoulpe — essai sur RTX 5070 Ti Laptop

Le lanceur Windows demande à Chrome le GPU haute performance dans un profil séparé. Le compteur en haut à gauche affiche le GPU détecté. Lancer directement le HTML peut encore sélectionner Intel. Le lanceur ne modifie aucun réglage global de Windows ou du pilote.

## Version livrée

[Données brutes de la dernière passe](rtx-jeu.json)

| Carte | FPS moyens | Médiane par image | 99e percentile | Pire intervalle mesuré | Tirs joueur + bots |
|---|---:|---:|---:|---:|---:|
| Quai Azur | 206,7 | 4,2 ms | 8,5 ms | 17 ms | 87 + 32 |
| Docks Corail | 203,4 | 4,2 ms | 8,4 ms | 21 ms | 83 + 39 |
| Prisme Abyssal | 218,6 | 4,2 ms | 8,4 ms | 13 ms | 85 + 37 |

Aucun intervalle supérieur à 33,4 ms dans ces trois fenêtres de mesure. Le budget de 240 FPS est de 4,17 ms. Cette cible n’est pas tenue en continu. La carte graphique confirmée par WebGL est la NVIDIA GeForce RTX 5070 Ti Laptop GPU via ANGLE Direct3D 11. La dalle 240 Hz fonctionne en 2 560 × 1 600. La scène 3D garde le plafond de pixels de la version précédente, avec un tampon de 1 821 × 1 138 relevé à la fin de chaque carte. La fenêtre occupe tout l’écran.

## Protocole et limites

Chaque carte est testée en mode Élimination avec neuf bots et un joueur automatisé au Requin. Quatre vagues de quatre secondes après le décompte. Les équipes sont rapprochées au centre, le joueur vise et se déplace latéralement. Les quatre premières secondes servent à la mise en route et ne comptent pas dans la moyenne. Pics de cette première vague de 21, 21 et 25 ms sur la dernière passe.

Les mesures utilisent les intervalles réels entre callbacks requestAnimationFrame. Elles décrivent le rythme auquel le navigateur fournit les images au jeu. Elles ne mesurent ni le délai souris-écran ni la stabilité sur une partie longue. Les captures vidéo sont faites séparément.

## Autres essais

Avant le dernier ajustement de la sortie du canon et des impacts, [un profil de test neuf](rtx-froid.json) a montré un pic de 333 ms en mise en route et 292 ms en combat sur Quai Azur. Après [relance dans le même profil](rtx-relance.json), la moyenne variait de 219,8 à 228,3 FPS. Le jeu peut encore saccader au premier démarrage. L’ordre des cartes, le nombre de tirs et les déplacements varient, donc ces essais ne permettent pas d’attribuer tous les écarts au cache.

## Vérification locale

- Le script `npm run bench:rtx` exige la RTX 5070 Ti, vérifie les dimensions de l’écran et écrit les mesures dans atelier/rtx-local.json.
- Le script `npm run qa` contrôle les cartes, héros, armes, skins, modes, déplacements, stand de tir, animations du squelette, grappin des bots et salon local à deux clients.
- La [vidéo de démonstration](Action.mp4) montre une séquence de déplacements scénarisée, capturée depuis le moteur sans interface ni son à 30 images/s. Elle ne sert pas au calcul des FPS.

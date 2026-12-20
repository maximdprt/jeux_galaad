# GRAVIPOULPE

FPS de territoire sur trois arènes plates. Peins le sol avec tes quatre alliés. Après trois minutes, la plus grande surface gagne.

## Jouer

Ouvre dist/index.html dans Chrome ou Edge après compilation. Choisis « Jouer contre des bots », ton arme et la carte, puis « C’est parti ». Les fichiers compilés fonctionnent hors ligne.

- ZQSD ou WASD pour courir, souris pour viser, clic gauche pour tirer
- Maj dans ton encre pour nager et recharger, Espace pour bondir, une deuxième fois en vol pour changer de direction. Maintiens Maj pendant la descente pour frapper le sol et projeter de l'encre
- E pour le dash directionnel (2,4 s de recharge), clic droit maintenu pour le grappin
- Tab pour les scores, Échap pour la pause

## Développement

Avec Node 22.20 ou compatible, exécute npm ci puis npm run build. npm run dev lance Vite. npm run qa compile puis lance deux clients Chrome dans un salon de test.

## Réseau local

Sur un réseau privé de confiance, lance npm run lan sur une seule machine. Tous les joueurs ouvrent la même adresse HTTP affichée pour le réseau local. Crée un salon et partage son code. Les bots complètent les équipes. Garde le serveur et l’onglet hôte actifs. Ce relais local sans authentification ne doit pas être exposé sur Internet.

## Équipage et arsenal

Chaque poulpe peut utiliser les neuf armes. Volt recharge son dash en 1,5 s. Perle double les soins pendant la nage. Atlas réduit les dégâts des attaques de 18 %. Nimbus peut sauter trois fois. Raja récupère 35 % du réservoir par élimination.

Résonance rebondit une fois. Méduse touche un deuxième adversaire visible à moins de 6,5 unités de la première cible. Maintiens puis relâche le tir pour charger le disque guidé d’Éclipse. Naja tire trois projectiles par rafale.

Les sources signalées par des losanges turquoise rechargent le réservoir. Docks Corail propose deux tremplins latéraux supplémentaires. Sur Prisme Abyssal, le double cercle violet délimite la zone de faible gravité.

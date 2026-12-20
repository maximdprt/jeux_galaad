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

## Skins d'armes

Sept familles animales habillent les armes existantes, avec trois skins chacune (A, B, C des planches d'atelier/arsenal). Le jeu reste le même : seul l'aspect change.

| Famille | Arme jouable | A | B | C |
|---|---|---|---|---|
| Requin | Rafale corail | Grand blanc | Marteau | Baleine |
| Dauphins | Nautilus (un pistolet de chaque côté, tirs alternés) | Lagon | Perle rose | Abysse doré |
| Manta | Gyroflux | Nuit étoilée | Améthyste | Corail |
| Espadon | Harpon boréal | Voilier | Impérial | Spectre |
| Homard | Canon abyssal | Braise | Saphir | Nacre |
| Anguille | Méduse | Foudre | Jumelles | Néon |
| Hippocampe | Naja | Rubis | Dragon perle | Jade |

Le skin A est offert. Chaque match terminé avec une arme lui rapporte 5 points, plus 2 par élimination et 5 en cas de victoire. B se débloque à 25 points, C à 70. Le choix se fait sous les cartes d'armes, la progression est enregistrée dans le navigateur. Le réservoir garde toujours la couleur de l'équipe. Les bots portent un skin fixe selon leur numéro. ?skins=all débloque tout pour les tests, ?ancien=1 réaffiche l'ancien arsenal.

Les modèles sont construits en three.js dans src/game/arsenal.js. Les vignettes du menu (src/ui/skins) sont des rendus de ces modèles, produits par qa/arsenal-thumbs.html.

## Équipage et arsenal

Chaque poulpe peut utiliser les neuf armes. Volt recharge son dash en 1,5 s. Perle double les soins pendant la nage. Atlas réduit les dégâts des attaques de 18 %. Nimbus peut sauter trois fois. Raja récupère 35 % du réservoir par élimination.

Résonance rebondit une fois. Méduse touche un deuxième adversaire visible à moins de 6,5 unités de la première cible. Maintiens puis relâche le tir pour charger le disque guidé d’Éclipse. Naja tire trois projectiles par rafale.

Les sources signalées par des losanges turquoise rechargent le réservoir. Docks Corail propose deux tremplins latéraux supplémentaires. Sur Prisme Abyssal, le double cercle violet délimite la zone de faible gravité.

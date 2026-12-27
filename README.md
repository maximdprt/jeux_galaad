# GRAVIPOULPE

FPS 5v5 sur trois arènes de 96 × 116 avec deux étages au-dessus du sol. Survie donne trois vies par joueur. Élimination se gagne à 100 éliminations par équipe. Capture exige de tenir le centre 100 secondes cumulées, sans adversaire dans la zone. Duel oppose deux poulpes, le premier à 10 gagne, contre un bot ou en ligne. Compétitif impose un mode et une carte qui changent toutes les deux heures et fait monter un rang gardé dans le navigateur. La pression d’eau remonte seule quand tu ne tires pas. Les projectiles ont une trajectoire propre à chaque arme.

## Arsenal

Requin, Dauphins, Hippocampe, Manta, Espadon, Marteau, Huître, Méduse et Nautile proposent chacun trois finitions. Tout est libre. Clique sur la lettre dans la sélection des armes. Les skins ne changent aucune statistique.

Marteau, Huître, Méduse et Nautile sont construits en code dans src/game/poissons.js. Le fichier atelier/arsenal/Visionneuse.html présente les modèles Blender. Le générateur Blender atelier/arsenal/build.py réutilise les primitives de atelier/blender/equipage.py. Les personnages animés de src/models viennent de atelier/blender/Jeu. Pour régénérer les icônes après modification des GLB, lance node qa/icons.mjs avant la compilation.

## Jouer

Sur le portable Windows équipé de la RTX, double-clique sur **Jouer-RTX.cmd**. Le lanceur crée un profil Chrome dédié dans %LocalAppData%\Gravipoulpe\Profil-RTX et demande le GPU haute performance. Vérifie le nom du GPU dans le compteur en haut à gauche en partie. Alt + F4 ferme la fenêtre plein écran. Les sauvegardes des autres profils restent séparées.

Pour jouer sans le lanceur, ouvre dist/index.html dans Chrome ou Edge après compilation. Choisis « Contre les bots », ton arme et la carte, puis « C’est parti ». Les fichiers compilés fonctionnent hors ligne.

- ZQSD ou WASD pour courir, souris pour viser, clic gauche pour tirer
- Tes tirs laissent de l'eau à ta couleur au sol et aux murs pendant 8 s
- Maj maintenu : surfer sur ton eau, 40 % plus vite. C maintenu : plonger dedans, moins visible, la pression remonte trois fois plus vite
- Espace pour sauter, une deuxième fois en vol pour changer de direction. Maintenu contre un mur mouillé, tu grimpes
- Clic droit maintenu : se balancer à une ancre ou un plafond, relâcher pour partir avec l'élan
- Avec l’Espadon, clic droit vise dans la lunette et A sert au balancier
- E pour la technique de ton pilote, à choisir avant le match. Les touches se changent dans Commandes
- F pour signaler une position pendant quatre secondes, Tab pour les scores, Échap pour la pause

Le **Stand de tir** est accessible dans le menu solo après le choix de l’arme. Les trois cibles reviennent après 0,7 s et ne comptent pas pour les skins. Leurs distances de 5, 15 et 30 m sont mesurées depuis la position de départ.

Après compilation, npm run bench:rtx lance les trois cartes en plein écran avec neuf bots et vérifie que Chrome utilise la RTX 5070 Ti. Ne pas changer de fenêtre pendant le test. Les mesures sont dans atelier/rtx-local.json.

## Développement

Avec Node 22.20 ou compatible, exécute npm ci puis npm run build. npm run dev lance Vite. npm run qa compile puis lance deux clients Chrome dans un salon de test.

## Mesures en plein écran

Sous Windows avec Chrome et une RTX 5070 Ti, lance `npm run bench:matches` pour reconstruire le jeu et jouer automatiquement trois parties de Survie complètes dans un profil de test. Laisse la fenêtre au premier plan. Le script contrôle le GPU et les dimensions de l’écran, puis écrit les mesures après chaque résultat dans `atelier/Matchs-RTX.json`. Lance `node qa/report.mjs` pour actualiser [le bilan](atelier/Matchs-RTX.md). Les mesures ne sont pas celles du test court `bench:rtx`.

Les trois sols sont préparés en parallèle par des workers au lancement. Les données 3D restent intégrées au HTML hors ligne dans des blocs séparés du JavaScript. Pour actualiser [la planche des modèles](atelier/Modeles-RTX.jpg), exécute `node qa/gallery.mjs` après la génération des icônes.

## Réseau local

Sur un réseau privé de confiance, lance npm run lan sur une seule machine. Tous les joueurs ouvrent la même adresse HTTP affichée pour le réseau local. Crée un salon et partage son code. Les bots complètent les équipes. Garde le serveur et l’onglet hôte actifs. Ce relais local sans authentification ne doit pas être exposé sur Internet.

## En ligne (Vercel)

- Site : https://gravipoulpe.vercel.app (déployé automatiquement à chaque push sur `main`).
- Galerie des effets, dont ceux à valider : https://gravipoulpe.vercel.app/atelier-vfx.html
- Build web : `npm run build:web` → `dist-web/` (assets séparés et hachés, cache immuable). Le build hors ligne en un seul fichier reste `npm run build` → `dist/index.html`.
- Modèles : les GLB Blender d'origine (atelier/blender, atelier/arsenal, src/models) ne sont jamais servis. `npm run models` en fait des copies compressées meshopt dans `src/models/web/` (32 Mo → 8 Mo) ; relancer après chaque export Blender.
- En ligne : pair à pair WebRTC (PeerJS). Le premier joueur d'un salon relaie les autres ; s'il part, un autre reprend. Le serveur PeerJS public ne sert qu'à la mise en relation. Pas de serveur de jeu à payer. Le LAN (`npm run lan`) reste disponible.
- Skins : tous libres pendant les essais ; `?skins=lock` active le déblocage par points.

## Skins d'armes

Neuf familles animales habillent les armes existantes, avec trois skins chacune (A, B, C des planches d'atelier/arsenal). Le jeu reste le même : seul l'aspect change.

| Famille | Arme jouable | A | B | C |
|---|---|---|---|---|
| Requin | Rafale corail | Grand blanc | Marteau | Baleine |
| Dauphins | Nautilus (un pistolet de chaque côté, tirs alternés) | Lagon | Perle rose | Abysse doré |
| Manta | Gyroflux | Nuit étoilée | Améthyste | Corail |
| Espadon | Harpon boréal | Voilier | Impérial | Spectre |
| Hippocampe | Naja | Rubis | Dragon perle | Jade |
| Marteau | Corps à corps, 1,5 m | Requin | Tigre | Abyssal |
| Huître | Fronde à perle | Nacre | Perle noire | Corail |
| Méduse | Tir en cloche, trois petites décharges | Améthyste | Corail | Lagon |
| Nautile | Seau, grande arche d’eau | Mandarine | Perle noire | Corail rose |

Tous les skins sont libres. Le choix se fait sous les cartes d'armes, la progression est enregistrée dans le navigateur. Le réservoir garde toujours la couleur de l'équipe. Les bots portent un skin fixe selon leur numéro. ?skins=all débloque tout pour les tests, ?ancien=1 réaffiche l'ancien arsenal.

Les modèles sont construits en three.js dans src/game/arsenal.js. Les vignettes du menu (src/ui/skins) sont des rendus de ces modèles, produits par qa/arsenal-thumbs.html.

## Équipage et arsenal

Chaque poulpe peut utiliser les neuf armes. Volt recharge ses mouvements 15 % plus vite. Perle se soigne deux fois plus vite hors combat. Atlas réduit les dégâts des attaques de 18 %. Nimbus peut sauter trois fois. Raja récupère 35 % de pression par élimination. La pression d’eau remonte seule après 0,65 s sans tir et se remplit en 1,8 s.

Marteau touche une seule cible à 1,5 m, jamais à travers un mur. Maintiens puis relâche pour tendre la fronde de l’Huître : la tête rapporte un bonus. Méduse part en cloche et électrise un peu sa cible. Nautile jette une arche d’eau par-dessus les obstacles. Hippocampe tire trois projectiles par rafale.

Les sources signalées par des losanges turquoise rechargent le réservoir. Docks Corail propose deux tremplins latéraux supplémentaires. Sur Prisme Abyssal, le cercle violet segmenté délimite la zone de faible gravité.

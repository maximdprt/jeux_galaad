# Mission Claude Opus • GRAVIPOULPE, arènes sous pression

Travaille sur la copie locale actuelle de maximdprt/jeux_galaad. Préserve les modifications non commitées. Si tu ne disposes que du dépôt distant, demande le dossier source récent avant de remplacer les modèles. Réalise les fonctionnalités dans le vrai jeu Three.js, puis livre une URL de production Vercel. Le propriétaire fait les essais de jeu lui-même. Ne lance ni parties, ni bots, ni captures du jeu, ni benchmarks. Tu peux compiler, examiner statiquement les fichiers, vérifier le déploiement HTTP et signaler les essais manuels restants. Ne promets pas 240 FPS constants.

## Décisions du joueur

Lis les cinq lignes copiées depuis CHOISIR.html jointes à ce brief. Elles priment sur mes préférences. Si une ligne manque, laisse les trois variantes accessibles au choix dans le menu de ce pilote, par défaut A. Une seule active à la fois. Les fiches Shift sont des trajectoires stylisées, chiffres dans l'ordre des poses. Vue de profil pour les sauts et les corniches, du dessus pour les déplacements horizontaux.

### Volt
- Volt-A Double vrille — Deux roulades libres de 3 m en 0,19 s chacune. Réoriente la seconde sous 0,8 s. Recharge 3 s.
- Volt-B Ricochet — Bond de 4 m puis rebond mural de 2 m. Recharge 3 s.
- Volt-C Slalom — Deux crochets de 2 m liés en 0,42 s. Inverse avec la direction. Recharge 2,6 s.

### Perle
- Perle-A Ressac — Avance de 4 m, rappuie sous 1 s pour revenir par le même chemin. Recharge 4 s.
- Perle-B Cloche — Bond de 2,8 m puis descente freinée 0,5 s. Recharge 3 s.
- Perle-C Sillage — Accélère de 35 % sur une courbe dirigée pendant 1 s. Recharge 3 s.

### Atlas
- Atlas-A Bélier — Charge rectiligne de 5 m en 0,46 s. Freinage lisible, aucun dégât. Recharge 3,6 s.
- Atlas-B Ancre — En vol, plonge vers un point à 3 m puis glisse 1 m. Recharge 2,6 s.
- Atlas-C Treuil — Hisse-toi sur une corniche de 3,5 m maximum en 0,5 s. Recharge 3 s.

### Nimbus
- Nimbus-A Alizé — Déviation aérienne de 4 m, conserve la vitesse verticale. Recharge au sol après 2,5 s.
- Nimbus-B Ascenseur — Jet vertical de 4,6 m, sans cumul de saut. Recharge 4 s.
- Nimbus-C Planeur — Maintiens pour planer 1,1 s à 6 m/s. Recharge 4 s.

### Raja
- Raja-A Orbite — Arc de 110° autour du point visé à 2,5 m, côté choisi. Recharge 3 s.
- Raja-B Pas royal — Feinte latérale de 1 m puis fente de 3,5 m en diagonale. Recharge 3 s.
- Raja-C Paroi — Course sur mur de 0,75 s puis impulsion vers la sortie. Recharge 3,5 s.

Associe Volt et Dauphins par défaut mais garde toutes les combinaisons libres. Shift gauche ou droit déclenche sur front montant. Lit ZQSD/WASD ou stick dans la base de caméra projetée au sol, normalise la diagonale, avance sans entrée. Pour Volt A, une pression par roulade, choix indépendant à 360°, rotation visuelle de 360° autour de l’axe perpendiculaire au trajet, caméra FPS stable. Interromps au mur, pas de traversée, pas de double dépense. Fenêtre de 90 ms pour enchaîner. Les actions verticales respectent plafonds et faible gravité. Un seul mouvement forcé à la fois. Supprime le dash universel E redondant, garde le grappin court avec son délai, empêche le cumul instantané. Revois passifs, en particulier le soin de Perle lié à la nage et le dash de Volt. Montre les charges et le délai sur le HUD. Pas d’invincibilité gratuite.

## Eau et combat

Dans src/game/weapons.js conserve les IDs et MAIN_WEAPONS. Ne réactive ni 3 ni 4. Fiches/ contient les neuf profils, Tirs/ fournit un SVG et un PNG par effet. Formes à reconstruire en volume, pas des panneaux plaqués à la caméra. Quantités visuelles indicatives, conserver les dégâts, la cadence et les collisions existantes dans la première passe.

- 5 • Requin — Aiguilles courtes en rafale continue
- 0 • Dauphins — Deux fuseaux alternés gauche et droite
- 1 • Manta — Éventail de sept gouttes
- 2 • Espadon — Lance comprimée après charge
- 6 • Homard — Capsule lourde, éclatement radial
- 8 • Anguille — Filament vers une seconde cible visible
- 10 • Hippocampe — Trois perles espacées par rafale
- 7 • Résonance — Un rebond, angle réfléchi
- 9 • Éclipse — Disque annulaire guidé après charge

Dauphins alterne la bouche de sortie sans doubler les dégâts. Manta conserve sept trajectoires. Espadon allonge sa pointe avec la charge. Homard ne touche chaque cible qu’une fois par impact. Anguille ne traverse pas les murs. Hippocampe respecte les délais des trois tirs. Résonance réfléchit une fois sur la normale. Éclipse limite sa courbure. Le tir part visuellement de la buse et converge vers le point visé, avec contrôle d’obstacle entre le canon et la mire. Collision balayée entre deux positions physiques. Eau en géométrie effilée opaque à reflets peints, liseré blanc et cœur cyan, anneaux et gouttes fugaces recyclés. Un accent d’équipe discret. Aucune lumière dynamique par tir.

Retire peinture, marquage, plongeon, accroupissement et recharge par immersion du jeu, bots, réseau, aides et interface. Recherche swimHeld, swimming, rollPaint, splats, ink, paint, sans supprimer les matériaux nécessaires aux modèles. Remplace la jauge par pression d’eau, recharge automatique après 0,65 s sans tir, pleine en 1,8 s à ajuster. Conserve Survie 3 vies chacun, course à 100 éliminations et capture par présence uniquement, en 5v5.

## Modèles et animation

Compare Refs/, Prise.png et les visionneuses 3D sous tous les angles. Le ZIP modèles contient les fichiers Blender et GLB. Les sept familles A/B/C ont 21 variantes. Résonance et Éclipse sont procédurales, voir src/game/relics.js et Refs/Concepts.png. Tous les héros et skins doivent rester libres pendant les essais, sans écraser gp.arsenal. Actualise les assertions de verrouillage dans qa/fleet.mjs pour le mode libre, sans les lancer.

Méthode de construction reproductible
1. Pars de atelier/blender/equipage.py et atelier/arsenal/build.py. Travaille en unités cohérentes. Fixe d'abord silhouette en face, profil, dessus et trois quarts, origine et axes. Vérifie que le profil reste identifiable à 100 px. Ne remplace pas le volume par une image.
2. Manteau lisse, joues chaudes, iris à deux reflets, sourcils expressifs. Tentacules par courbes échantillonnées, rayon décroissant, anneaux orientés selon tangente, ventouses creuses suivant la normale. Poids continus entre articulations. Peau vernie, tissu mat, accessoires métalliques. Peins les gradients dans les couleurs de sommets. Conserve ossature et noms identiques pour les deux niveaux de détail.
3. Armes par profils tournés et sections interpolées, chanfreins aux silhouettes, ailerons bombés, réservoir avec faux ménisque, raccords et repères mécaniques. Garde des matériaux partagés. Détaille surtout les faces arrière visibles en FPS. Exporte GLB avec animations et couleurs, synchronise atelier/blender/Jeu avec src/models et régénère les icônes hors jeu. Ne remplace jamais les originaux de référence.
4. Dans src/game/fleet.js, viewmodel.js et octopusModel.js, donne à chaque arme des repères locaux GripRear, GripFront et Muzzle, deux buses pour Dauphins. Deux tentacules visibles, un enroulé sur la détente, l’autre sous le garde-main. Pour Dauphins, un par arme. Contraintes IK courtes sur les bras de prise, ventouses vers la poignée, garde le centre du viseur libre. Les six autres portent la locomotion. Les deux vues partagent l'horloge de tir. Ne déplace pas les colliders avec les os.

Poses et signaux à créer
- Course sur 0,48 s, appuis croisés à 0 et 50 %, compression à 12 %, extension à 32 %, pointes en retard de 60 ms. En saut, replie puis ouvre les bras avant réception. Adapte le cycle à la distance parcourue. Garde les yeux sur la cible.
- Shift, anticipation corporelle dès la première image sans retard de commande, corps comprimé à 15 %, extension à 55 %, reprise d’appui à 90 %. Lisible côté ennemi. Anime le corps externe, en FPS seulement l’arme et les bras. Pas de roulis forcé.
- Tir à 0 ms, impulsion arrière de 2 à 5 cm à 35 ms, soutien qui absorbe à 65 ms, ressort amorti à 145 ms. Interpole sur tir suivant, ne cumule pas la dérive. Viser rapproche l’arme en 140 ms. Recharge par soupape et mouvement du tentacule avant.
- KO à 0 ms, déprise et yeux surpris à 80 ms, repli à 180 ms, silhouette éclatée en gouttes à 320 ms, disparition à 480 ms. Désactive immédiatement les dégâts et collisions du mort. Réapparition avec expansion courte et protection lisible.
- Élimination confirmée par le serveur, viseur contracté 90 ms, nom 1,4 s. Séries de 3, 5 et 8 sans mourir, badges Courant, Déferlante, Léviathan. Animation périphérique 0,75 s, sons originaux à 2, 3 et 4 notes, aucun avantage de dégâts. Évite les doublons en réseau. Réinitialise au KO et au changement de manche.
- Son original en couches, clic sec, pression grave, claquement humide. Variation de hauteur ±3 %, spatialisation des adversaires et limite de voix. Distingue impact décor, touche et élimination. Priorité au signal de kill. Ne copie aucun son, modèle ou personnage de jeu commercial.
- Dans le pas fixe, partage mouvement et collisions entre humains et bots. Réplique identifiant, instant de début, direction, phase, charges, arme, tir et KO. Interpole les adversaires avec l’horloge de simulation. Ne transmets pas chaque os. Mets à jour la navigation des bots, notamment courbes, sauts et sorties en hauteur.

## Trois arènes

Aquarium.png est la cible visuelle. Conserve les trois identités et la gravité. Dans src/world/courts.js et courtPaint.js vise en première passe 96 × 116 au lieu de 80 × 96. Sol solide continu, vitres antidérapantes à arêtes dépolies, joints opaques, bandes contrastées. Sous les dalles, aquarium de 3 à 6 m, récifs groupés, deux bancs de poissons instanciés par secteur, caustiques précalculées. Pas de glace glissante, pas de reflets temps réel coûteux. Les vitrages des étages ne doivent pas faire disparaître les silhouettes. Aucun décor sous verre dans les collisions ou le tir.

Quai Azur, passerelle centrale à 4 m et balcons latéraux à 8 m. Docks Corail, deux boucles décalées, grues et rampes larges. Prisme Abyssal, anneau interrompu et deux tours reliées au puits de faible gravité. Deux accès minimum et une sortie par position haute, dont un accès sans pouvoir. Conserve une route basse abritée. Casse les axes de tir vers les spawns. Ajuste limites, volumes de collision, objectifs, navigation et génération du sol ensemble.

## Performances et publication

Budget cible 4,17 ms à 240 Hz, sans garantie. Conserve workers de sol, préchargement des shaders, préparation HUD, LOD avec hystérésis, interpolation et pools. Limite la transparence superposée, regroupe les géométries statiques par secteur et matériau, évite toute allocation dans la boucle chaude. Conserve le plafond de pixels actuel et un réglage automatique unique. Ne force pas 100 % CPU/GPU. Le navigateur choisit le GPU sur le Web.

Conserve le build hors ligne. Crée un build web Vite séparé sans viteSingleFile ni gros assets base64, GLB et WebP hachés, chargement prioritaire du pilote, équipement et carte sélectionnés. Exclure archives, .blend, références, scripts de conception et sorties locales du site public, garder les GLB effectivement importés pour compiler. Déployer dist web sur Vercel. Cache immutable pour noms hachés, HTML revalidé. Vérifier les chemins et types MIME, aucune clé côté client.

server.mjs est un relais LAN, contrôle Origin HTTP local et conserve rooms en mémoire. Ne le publie pas tel quel. Adapter les salons à WSS sur Vercel Functions avec Fluid compute selon la documentation courante. Origines HTTPS autorisées, jetons de salon, validation des messages, quotas, reconnection et reprise à expiration, coordination des salons entre instances par stockage ou pub/sub partagé intégrable à Vercel. Ne présume pas que deux connexions arrivent sur le même processus. Conserver le LAN. Si un service payant ou un accès manque, exposer précisément le blocage, ne pas souscrire sans accord. Publier le site sur le projet Vercel autorisé, communiquer URL et état réel du multijoueur. Ne pas annoncer une validation en partie.

Références à étudier
- [Guide vidéo Dualies, risques à 3 min et gameplay à 5 min 23](https://www.youtube.com/watch?v=Es7k3ewES4A&t=323s). Observer la lecture avant/après esquive, le temps de reprise et les confirmations sonores. Les timings du brief sont des propositions originales.
- [WebSockets et durée des connexions Vercel](https://vercel.com/docs/functions/websockets)
- [Vite sur Vercel](https://vercel.com/docs/frameworks/frontend/vite)

Termine par les fichiers modifiés, l’URL, les limites réelles et une courte liste d’essais manuels pour le propriétaire. Ne lance pas le jeu.
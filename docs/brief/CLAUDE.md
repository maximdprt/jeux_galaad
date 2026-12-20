# Gravipoulpe

Lis 01-COLLER-DANS-CLAUDE.txt avant toute modification. Réponds en français. Préserve cette copie locale et les choix de l’auteur. Les spécifications récentes du brief priment sur les anciens documents. Aucun choix A/B/C par défaut.

- DEMARRER.html fonctionne après extraction complète. Il ouvre le jeu, les visionneuses et les sept planches. Les choix sont temporaires et se copient dans le chat.
- Travaille dans Jeu/ avec Node 22.12+ ou Node 24. Modifie src/, jamais directement dist/. Le build fourni est celui du projet initial. Conserve une copie avant de le remplacer.
- Depuis Jeu/, lance node --test qa/regles.test.mjs sans dépendances. Puis npm ci et npm run dev pour modifier le jeu. npm run build génère dist/index.html. npm run qa reconstruit puis teste avec Chrome. npm run lan lance le serveur réseau.
- Tests.txt est un historique fourni par l’auteur. Refais les vérifications et précise ce qui a réellement été exécuté.
- Les modèles légers restent à intégrer. Les propositions d’armes sont des illustrations. Voir Prompts/ pour les détails. Ne publie rien.

Sur Mac, depuis la racine extraite, zsh BUILD-MAC.command installe les dépendances, construit dans Jeu/dist-next puis sauvegarde et remplace le HTML uniquement après succès. Accès npm requis.

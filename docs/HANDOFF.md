# Passation — état du chantier

À lire avec `GAME_BIBLE.md` et `docs/ARCHITECTURE.md`.

## Où on en est
- Jeu façon Splatoon (3e personne, 5 contre 5, Guerre de territoire 3 min) sur des planètes à gravité sphérique.
- Fait et testé : monde (planètes, décor, ciel, trou noir), peinture par sommet (`src/world/paint.js`), physique du poulpe avec nage dans l'encre et rampes (`src/game/body.js`, `src/world/arena.js`), armes (Gicleur, Rouleau, Harpon-charge, Mitraillette, Tromblon, Bombe, Trou noir — `src/game/weapons.js`), caméra 3e personne, chef d'orchestre `src/game.js`, audio (`src/core/audio.js`), réseau (`src/core/net.js`, 57/57 tests).
- En cours : interface (`src/ui/ui.js` + `ui.css`), modèle du poulpe en forme nage (`src/game/octopusModel.js`), IA des bots Guerre de territoire (`src/game/bot.js`).
- L'ancienne version FPS est dans la branche `archive/fps-arene`.

## Lancer
`npm install` puis `npm run dev`. Test du cœur sans l'UI : `npx vite --config qa/vite.stub.config.js`.

#!/bin/zsh
set -eu
cd "$(dirname "$0")/Jeu"
if ! command -v npm >/dev/null; then
  echo "Installe Node.js 24 pour reconstruire le jeu. Pour jouer directement, ouvre DEMARRER.html."
  exit 1
fi
node --test qa/regles.test.mjs
npm ci --no-fund --no-audit
npm run build -- --outDir dist-next
test -s dist-next/index.html
mkdir -p dist
if [[ -f dist/index.html ]]; then
  cp -p dist/index.html "dist/sauvegarde-$(date +%Y%m%d-%H%M%S).html"
fi
mv dist-next/index.html dist/index.html
echo "Build terminé."
open ../DEMARRER.html

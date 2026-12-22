#!/bin/sh
# Toute la suite, un essai après l'autre. Usage : sh qa/tout.sh [noms]
cd "$(dirname "$0")/.."; mkdir -p qa/runs/suite
L="${*:-courts crew pvp fleet dynamics mobilite jeu tirs-regles lan p2p arriere-plan skins $(cd qa; ls scenarios/*.mjs | sed 's/\.mjs//')}"
for t in $L; do
  j=qa/runs/suite/$(echo $t | tr / _).log; d=$(date +%s)
  if timeout 400 node qa/$t.mjs >$j 2>&1; then r=OK; else r=ECHEC; fi
  echo "$r $t $(($(date +%s)-d))s"
done

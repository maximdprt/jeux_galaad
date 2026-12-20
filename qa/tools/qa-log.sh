#!/usr/bin/env bash
# qa-log.sh : ajoute une ligne au journal des décisions (TSV, une ligne par décision).
# Usage : qa-log.sh <fichier.tsv> <phase> <decision> <pourquoi> <preuve> <resultat>
# Exemple : qa-log.sh qa/journal.tsv correction "friction du pneu 0.6 -> 0.85" "le joueur glisse au virage" "qa/runs/.../summary.md" "VÉRIFIÉ"
set -euo pipefail
if [ "$#" -ne 6 ]; then echo "Usage : $0 <fichier.tsv> <phase> <decision> <pourquoi> <preuve> <resultat>" >&2; exit 2; fi
f="$1"; shift
clean() { local v="${1//$'\t'/ }"; v="${v//$'\n'/ }"; v="${v//$'\r'/ }"; case "$v" in [=+\-@]*) v="'$v";; esac; printf '%s' "$v"; }
mkdir -p "$(dirname "$f")"
if [ ! -s "$f" ]; then printf 'date\tphase\tdecision\tpourquoi\tpreuve\tresultat\n' > "$f"; fi
printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(clean "$1")" "$(clean "$2")" "$(clean "$3")" "$(clean "$4")" "$(clean "$5")" >> "$f"

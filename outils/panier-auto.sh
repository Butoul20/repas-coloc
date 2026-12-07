#!/usr/bin/env bash
# Popote : remplit le panier Leclerc Drive quand la coloc l'a demandé dans l'appli.
# Cron toutes les 5 min. Ne fait qu'un appel GitHub tant que rien n'est demandé ;
# Claude n'est lancé qu'une fois par demande (statut panier_demande → en_cours).
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
export TZ="Europe/Paris"
DIR="$(cd "$(dirname "$0")" && pwd)"
LOGS="$HOME/logs/popote"; mkdir -p "$LOGS"
exec 9>"$LOGS/.lock"; flock -n 9 || exit 0

statut="$(python3 "$DIR/etat.py" statut 2>>"$LOGS/erreurs.log")" || exit 0
[[ "$statut" == "panier_demande" ]] || exit 0          # rien demandé, ou demande en erreur (à relancer depuis l'appli)

log="$LOGS/panier-$(date +%F_%H%M).log"
exec >>"$log" 2>&1
echo "=== demande de panier · $(date -Iseconds)"
python3 "$DIR/etat.py" debut || { echo "déjà pris en charge"; exit 0; }
liste="$(python3 "$DIR/etat.py" liste)" || { python3 "$DIR/etat.py" erreur "Liste de courses illisible"; exit 1; }
echo "$liste"

OUTILS=(
  mcp__claude_ai_Leclerc_Drive__get_store mcp__claude_ai_Leclerc_Drive__set_store
  mcp__claude_ai_Leclerc_Drive__get_cart mcp__claude_ai_Leclerc_Drive__search_product
  mcp__claude_ai_Leclerc_Drive__add_to_cart mcp__claude_ai_Leclerc_Drive__update_quantity
  ToolSearch
)
# Plugin Telegram coupé : sinon ce processus prend le bot à la session longue.
REGLAGES='{"enabledPlugins":{"telegram@claude-plugins-official":false}}'
sortie="$(cd "$DIR" && timeout 45m claude -p "$(cat "$DIR/PROMPT-PANIER.md")

Liste :
$liste" --model sonnet --settings "$REGLAGES" --allowedTools "$(IFS=,; echo "${OUTILS[*]}")" </dev/null)"
code=$?
echo "--- sortie claude (code $code)"; echo "$sortie"

json="$(printf '%s\n' "$sortie" | sed -n '/^<<<PANIER/,/^PANIER>>>/p' | sed '1d;$d')"
fichier="$(mktemp)"; printf '%s' "$json" > "$fichier"
if [[ -n "$json" ]] && python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert isinstance(d.get("articles"), list) and d["articles"]' "$fichier"; then
  python3 "$DIR/etat.py" resultat "$fichier" && echo "=== panier prêt"
else
  python3 "$DIR/etat.py" erreur "Le remplissage automatique a échoué ($(date +%H:%M)). Relance depuis l'appli ou demande à Claude."
  echo "=== échec"
fi
rm -f "$fichier"

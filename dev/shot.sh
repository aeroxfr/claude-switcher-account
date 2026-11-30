#!/bin/sh
# Capture de la fenêtre : dev/shot.sh <dossier-données> <fichier.png> [js à exécuter avant]
data="${1:?}"; out="${2:?}"; js="${3:-}"
CLAUDE_SWITCHER_DATA_ROOT="$data" CLAUDE_SWITCHER_SCREENSHOT="$out" CLAUDE_SWITCHER_EXIT_AFTER_SHOT=1 \
CLAUDE_SWITCHER_UPDATE_TEST_DELAY=99999999 CLAUDE_SWITCHER_SHOT_JS="$js" \
  node_modules/.bin/electron . >/dev/null 2>&1 &
pid=$!
i=0; while [ ! -f "$out" ] && [ $i -lt 40 ]; do sleep 0.5; i=$((i+1)); done
sleep 1; kill "$pid" 2>/dev/null; sleep 1

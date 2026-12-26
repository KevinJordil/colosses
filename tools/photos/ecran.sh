#!/bin/bash
# bash ecran.sh <n° de poste, 0 à 9> <dossier de sortie> <scène> [scène…]      L'écran entier, avec l'interface.
# Pas plus de 110 s d'un coup. FRAIS=1 : recharge la page. L, H : taille de l'écran. DOIGT=1 : écran tactile. Q : qualité. JS : un bout de code à lancer avant la photo.
here="$(cd "$(dirname "$0")" && pwd)"; n=$1; out=$(mkdir -p "$2" && cd "$2" && pwd); shift 2
exec timeout --foreground 110 docker run --rm --init --name "ecran-$n" --network host -u "$(id -u):$(id -g)" -e FRAIS -e L -e H -e Q -e DOIGT -e JS -v "$here":/photos:ro -v "$out":/out node:26-alpine node /photos/ecran.mjs "960$n" /out "$@"

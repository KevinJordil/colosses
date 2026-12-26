#!/bin/bash
# bash photo.sh <n° de poste, 0 à 9> <dossier de sortie> <scène> [scène…]
# FRAIS=1 : recharge la page d'abord (après un changement de code). L, H, Q : largeur, hauteur, qualité.
here="$(cd "$(dirname "$0")" && pwd)"; n=$1; out=$(mkdir -p "$2" && cd "$2" && pwd); shift 2
exec docker run --rm --network host -u "$(id -u):$(id -g)" -e FRAIS -e L -e H -e Q -v "$here":/photos:ro -v "$out":/out node:26-alpine node /photos/studio.mjs "960$n" /out "$@"

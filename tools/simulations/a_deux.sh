# bash a_deux.sh <dossier du jeu construit en mode development> [secondes] : le vrai serveur, deux joueurs, un abordage (Linux, docker).
here=$(cd "$(dirname "$0")" && pwd); racine=$(cd "$here/../.." && pwd); jeu=$(realpath "$1"); n="adeux-$$"; web=$((5300 + $$ % 90)); nav=$((9900 + $$ % 90))
trap 'docker rm -f "$n-serveur" "$n-nav" >/dev/null 2>&1' EXIT
docker run -d --rm --name "$n-serveur" --network host -e PORT=$web -e HOST=127.0.0.1 -e DIST="$jeu" -v "$racine/server":/s:ro -v "$jeu":"$jeu":ro node:26-alpine node /s/index.mjs >/dev/null
docker run -d --rm --name "$n-nav" --network host --cpus 4 --memory 5g --shm-size 1g --security-opt seccomp=unconfined mcr.microsoft.com/playwright:v1.65.1-noble bash -c 'exec $(ls /ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | head -1) --no-sandbox --user-data-dir=/tmp/p --mute-audio --window-size=640,400 --use-angle=swiftshader --enable-unsafe-swiftshader --disable-background-timer-throttling --disable-renderer-backgrounding --remote-debugging-port='"$nav"' about:blank' >/dev/null
sleep 3
docker run --rm --network host -v "$here":/t:ro node:26-alpine node /t/a_deux.mjs $nav "http://127.0.0.1:$web/" "${2:-40}"

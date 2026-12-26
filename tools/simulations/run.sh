# bash run.sh <version> <jobs> <sortie> <port> <navigateurs>
cd "$(dirname "$0")"
if [ "$(uname)" = Linux ]; then
  # Linux : tout tourne dans docker, sans écran. CPUS et MEM : cœurs et mémoire au plus pour les navigateurs. IMAGE : une image avec un Chromium.
  here=$PWD; name="sim-$4"; image=${IMAGE:-mcr.microsoft.com/playwright:v1.65.1-noble}
  docker rm -f "$name" "$name-nav" >/dev/null 2>&1
  docker run -d --rm --name "$name-nav" --network host --cpus "${CPUS:-4}" --memory "${MEM:-10g}" --shm-size 2g --security-opt seccomp=unconfined "$image" bash -c '
    nav=$(ls /ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | head -1)
    until (echo > /dev/tcp/127.0.0.1/'"$4"') 2>/dev/null; do sleep 0.3; done
    for i in $(seq 1 '"$5"'); do
      "$nav" --no-sandbox --user-data-dir=/tmp/p$i --mute-audio --window-size=320,200 --use-angle=swiftshader --enable-unsafe-swiftshader --disable-background-timer-throttling --disable-renderer-backgrounding --js-flags=--max-old-space-size=3000 --remote-debugging-port=$(('"$4"' + 100 + i)) "http://127.0.0.1:'"$4"'/sim" >/dev/null 2>&1 &
      sleep 1.5
    done; wait' >/dev/null
  docker run --rm --name "$name" --network host -u "$(id -u):$(id -g)" -v "$here":"$here" -w "$here" node:26-alpine node collect.mjs "$1" "$2" "$3" "$4"
  docker rm -f "$name-nav" >/dev/null 2>&1
  exit
fi
node collect.mjs "$1" "$2" "$3" "$4" & C=$!
sleep 1; PIDS=""
for i in $(seq 1 $5); do
  mkdir -p prof/$4-$i
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --user-data-dir="$(cygpath -w "$PWD/prof/$4-$i")" --no-first-run --disable-extensions --disable-sync --disable-background-networking --mute-audio --window-size=320,200 --disable-background-timer-throttling --disable-renderer-backgrounding "http://127.0.0.1:$4/sim" >/dev/null 2>&1 &
  PIDS="$PIDS $!"; sleep 1.5
done
wait $C; powershell -ExecutionPolicy Bypass -File ./mine.ps1 -Stop -Port "$4-"

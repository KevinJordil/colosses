#!/bin/bash
# bash poste.sh <n° de poste, 0 à 9> [dossier du projet]     Un serveur Vite ici, un navigateur sur la machine à carte graphique.
# Le tunnel SSH (ports 9600 à 9609 vers elle, 5200 à 5209 depuis elle) doit être ouvert : voir README.md.
n=$1; dir=${2:-$(cd "$(dirname "$0")/../.." && pwd)}; gpu=${GPU:-kevin@media}
docker rm -f "photos-vite-$n" >/dev/null 2>&1
docker run -d --rm --name "photos-vite-$n" --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -e CACHE="/tmp/vite-$n" -v "$HOME/colosses":"$HOME/colosses" -v "$dir":"$dir" -w "$dir" node:26-alpine npx vite --config "$dir/tools/photos/vite.config.mjs" --port "520$n" --strictPort --host 127.0.0.1 >/dev/null
ssh -o BatchMode=yes "$gpu" "docker rm -f photos-$n >/dev/null 2>&1; docker run -d --rm --name photos-$n --runtime=nvidia --gpus all -e NVIDIA_DRIVER_CAPABILITIES=all --network host --memory ${MEM:-2200m} --memory-swap ${MEM:-2600m} --oom-score-adj 900 --cpus 2.5 --shm-size 1g --security-opt seccomp=unconfined photos-colosses --headless=new --no-sandbox --user-data-dir=/tmp/p --remote-debugging-port=960$n --use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface --enable-gpu --ignore-gpu-blocklist --mute-audio --window-size=1300,800 --disable-background-timer-throttling --disable-renderer-backgrounding about:blank >/dev/null"
for i in $(seq 40); do curl -sf "http://127.0.0.1:960$n/json/version" >/dev/null && curl -sf "http://127.0.0.1:520$n/" >/dev/null && break; sleep 0.5; done
curl -s -X PUT "http://127.0.0.1:960$n/json/new?http://127.0.0.1:520$n/" >/dev/null && echo "poste $n prêt : $dir"

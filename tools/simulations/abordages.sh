# bash abordages.sh <adresse du jeu> <sortie.jsonl> <secondes> <navigateurs> '<cas en JSON>' : des abordages en série (Linux, docker), puis le tableau.
cd "$(dirname "$0")"; here=$PWD; nom="abordages-$$"; port=$((9700 + $$ % 200)); : > "$2"; sortie=$(realpath "$2")
docker run -d --rm --name "$nom" --network host --cpus "${CPUS:-$4}" --memory 8g --shm-size 1g --security-opt seccomp=unconfined mcr.microsoft.com/playwright:v1.65.1-noble bash -c '
  nav=$(ls /ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | head -1)
  for i in $(seq 1 '"$4"'); do "$nav" --no-sandbox --user-data-dir=/tmp/p$i --mute-audio --window-size=320,200 --use-angle=swiftshader --enable-unsafe-swiftshader --disable-background-timer-throttling --disable-renderer-backgrounding --remote-debugging-port=$(('"$port"' + i)) about:blank >/dev/null 2>&1 & done; wait' >/dev/null
sleep 3
for i in $(seq 1 "$4"); do docker run --rm --network host -u "$(id -u):$(id -g)" -v "$here":"$here":ro -v "$(dirname "$sortie")":"$(dirname "$sortie")" node:26-alpine node "$here/abordages.mjs" $((port + i)) "$1" "$sortie" "$3" 1 "$5" & done; wait
docker rm -f "$nom" >/dev/null 2>&1
python3 - "$sortie" <<'PY'
import json,sys,collections
rows=[json.loads(l) for l in open(sys.argv[1])]
by=collections.defaultdict(list)
for r in rows: by[r['cas']].append(r)
print(f"{'cas':26} {'n':>4} {'attaquant':>9} {'durée':>6}  fins")
for k,v in by.items():
    ok=[r for r in v if 'dur' in r]
    if not ok: print(f"{k:26} {len(v):4}  jamais amarrés"); continue
    why=collections.Counter(r['why'] for r in ok)
    print(f"{k:26} {len(ok):4} {100*sum(bool(r['won']) for r in ok)/len(ok):8.0f}% {sum(r['dur'] for r in ok)/len(ok):5.0f}s  {dict(why)}  équipages {sum(r['crew'][0] for r in ok)/len(ok):.1f}/{sum(r['crew'][1] for r in ok)/len(ok):.1f}")
PY

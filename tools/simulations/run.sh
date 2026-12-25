# bash run.sh <version> <jobs> <sortie> <port> <navigateurs>
cd "$(dirname "$0")"; node collect.mjs "$1" "$2" "$3" "$4" & C=$!
sleep 1; PIDS=""
for i in $(seq 1 $5); do
  mkdir -p prof/$4-$i
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --user-data-dir="$(cygpath -w "$PWD/prof/$4-$i")" --no-first-run --disable-extensions --disable-sync --disable-background-networking --mute-audio --window-size=320,200 --disable-background-timer-throttling --disable-renderer-backgrounding "http://127.0.0.1:$4/sim" >/dev/null 2>&1 &
  PIDS="$PIDS $!"; sleep 1.5
done
wait $C; powershell -ExecutionPolicy Bypass -File ./mine.ps1 -Stop -Port "$4-"

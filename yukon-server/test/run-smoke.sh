#!/bin/bash
# Sobe Hub + servidor do jogo SÓ durante o teste de fumaça (sem cliente web, sem navegador) e derruba tudo no fim.
export PATH="$HOME/.local/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)" # raiz do repositório, onde quer que ele esteja
LOG="$HOME/.cache/puffle-hub"; mkdir -p "$LOG"
PIDS=()
cleanup() { for p in "${PIDS[@]}"; do kill -- -"$p" 2>/dev/null || kill "$p" 2>/dev/null; done; sleep 1; echo "[processos temporários encerrados]"; }
trap cleanup EXIT

(cd "$ROOT/hub" && exec setsid node --env-file-if-exists=.env src/server.js > "$LOG/smoke-hub.log" 2>&1) &
PIDS+=($!)
(cd "$ROOT/yukon-server" && exec setsid npx babel-node ./src/World.js Login Blizzard > "$LOG/smoke-server.log" 2>&1) &
PIDS+=($!)

for i in $(seq 1 60); do
  ok_hub=$(curl -s -m 1 http://127.0.0.1:7070/health | grep -c ok)
  (echo > /dev/tcp/127.0.0.1/6111) 2>/dev/null && l=1 || l=0
  (echo > /dev/tcp/127.0.0.1/6112) 2>/dev/null && b=1 || b=0
  [ "$ok_hub" = "1" ] && [ "$l" = "1" ] && [ "$b" = "1" ] && break
  sleep 1
done
echo "hub=$ok_hub login=$l mundo=$b (após ${i}s)"

cd "$ROOT/yukon-server" && timeout 120 node test/smoke-live.mjs
echo "rc=$?"
echo "--- fim do log do servidor ---"; tail -5 "$LOG/smoke-server.log" | cut -c1-160

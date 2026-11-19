#!/usr/bin/env bash
# Puffle Hub: sobe/derruba tudo no WSL (Hub, servidor do jogo e cliente). Uso: ./dev.sh start|stop|restart|status|logs [nome]
# Pré-requisitos: MariaDB rodando (sudo service mariadb start), hub/.env e yukon-server/config/config.json (ver README).
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN="$ROOT/.dev"
mkdir -p "$RUN"
export PATH="$HOME/.local/bin:$PATH"

declare -A DIR=([hub]="$ROOT/hub" [server]="$ROOT/yukon-server" [client]="$ROOT/yukon")
ORDER=(hub server client)

alive() { [ -f "$RUN/$1.pid" ] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }

start_one() {
    local name="$1"
    if alive "$name"; then echo "  $name já está rodando (pid $(cat "$RUN/$name.pid"))"; return; fi
    # exec setsid: o PID guardado é o do próprio npm (líder do novo grupo), então o stop derruba tudo; a saída vai para o log
    # setsid -f separa o processo NA HORA (sem janela entre fork e setsid): quando o start vem de um atalho do Windows
    # (wsl.exe), a sessão acaba logo depois e mataria quem ainda não tivesse se separado. O próprio processo grava o seu
    # PID (= líder do grupo, então o stop derruba tudo). `tail -f /dev/null |` mantém o stdin aberto: babel-watch e
    # webpack serve encerram quando o stdin fecha.
    setsid -f sh -c 'cd "$1" && echo $$ > "$2" && exec sh -c "tail -f /dev/null | npm run dev" > "$3" 2>&1' _ "${DIR[$name]}" "$RUN/$name.pid" "$RUN/$name.log"
    echo "  $name iniciado (log: .dev/$name.log)"
}

stop_one() {
    local name="$1"
    if alive "$name"; then
        kill -- "-$(cat "$RUN/$name.pid")" 2>/dev/null || kill "$(cat "$RUN/$name.pid")" 2>/dev/null
        echo "  $name parado"
    fi
    rm -f "$RUN/$name.pid"
}

case "${1:-status}" in
    start)
        pgrep -x mariadbd >/dev/null || pgrep -x mysqld >/dev/null || echo "AVISO: MariaDB parado. Rode: sudo service mariadb start"
        [ -f "$ROOT/hub/.env" ] || echo "AVISO: falta hub/.env (copie hub/.env.example e defina HUB_SECRET)"
        [ -f "$ROOT/yukon-server/config/config.json" ] || echo "AVISO: falta yukon-server/config/config.json (copie config_example.json)"
        for n in "${ORDER[@]}"; do start_one "$n"; done
        echo "Jogo: http://localhost:8080   Hub: http://127.0.0.1:7070/health"
        ;;
    stop) for n in "${ORDER[@]}"; do stop_one "$n"; done ;;
    restart) "$0" stop; sleep 1; "$0" start ;;
    status)
        for n in "${ORDER[@]}"; do
            if alive "$n"; then echo "  $n: rodando (pid $(cat "$RUN/$n.pid"))"; else echo "  $n: parado"; fi
        done
        echo "  mariadb: $(pgrep -x mariadbd >/dev/null && echo rodando || echo parado)"
        echo "  hub /health: $(curl -s -m 2 http://127.0.0.1:7070/health || echo sem resposta)"
        ;;
    logs) tail -n 40 -f "$RUN/${2:-hub}.log" ;;
    *) echo "uso: $0 start|stop|restart|status|logs [hub|server|client]"; exit 1 ;;
esac

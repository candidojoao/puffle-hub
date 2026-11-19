@echo off
rem Puffle Hub: sobe Hub, servidor e cliente (no WSL) e abre o jogo no navegador.
rem Duplo clique. Para derrubar tudo: parar.cmd
setlocal
echo Subindo o Puffle Hub (WSL)...
wsl.exe -d Ubuntu-24.04 --cd "~/HUGE PROJECT/puffle-hub" -- ./dev.sh start
if errorlevel 1 (
  echo Falhou ao iniciar. Confira se o MariaDB esta rodando: wsl -d Ubuntu-24.04 -- sudo service mariadb start
  pause
  exit /b 1
)
echo Aguardando o jogo ficar pronto...
for /l %%i in (1,1,60) do (
  curl -s -o nul -m 1 http://localhost:8080/ && goto pronto
  ping -n 2 127.0.0.1 >nul
)
:pronto
start "" http://localhost:8080

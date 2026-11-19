# puffle-hub

Monorepo que reúne o cliente e o servidor do Yukon com um serviço próprio que liga os puffles aos bots.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `yukon/` | Cliente do jogo ([wizguin/yukon](https://github.com/wizguin/yukon)), trazido via `git subtree` a partir da branch `main`. Licença MIT original em `yukon/LICENSE`. |
| `yukon-server/` | Servidor do jogo ([wizguin/yukon-server](https://github.com/wizguin/yukon-server)), trazido via `git subtree` a partir da branch `master`. Licença MIT original em `yukon-server/LICENSE`. |
| `hub/` | Serviço Node que liga os puffles aos bots. Ainda vazio. |

## Assets de mídia

Os assets de mídia do jogo **não fazem parte deste repositório** e **nunca devem ser commitados**.
Obtenha-os à parte e mescle o conteúdo da pasta `assets` deles dentro de `yukon/assets/`
(como diz o README do Yukon: *"Merge contents of assets into the assets folder"*).
A pasta `yukon/assets/media/` está no `.gitignore`.

## Configuração

O config do servidor (`yukon-server/config/config.json`, criado a partir de `config_example.json`)
e os arquivos `.env` também estão no `.gitignore`.

## Atualizando o Yukon a partir do upstream

```sh
git subtree pull --prefix=yukon https://github.com/wizguin/yukon main
git subtree pull --prefix=yukon-server https://github.com/wizguin/yukon-server master
```


## Como rodar (WSL)

Pré-requisitos (uma vez):
1. MariaDB: `sudo apt install -y mariadb-server && sudo service mariadb start`; criar o banco `puffle_hub` e um usuário só dele; importar `yukon-server/yukon.sql` e `yukon-server/migrations/pet_bots.sql`.
2. `yukon-server/config/config.json` (a partir de `config_example.json`): banco, `crypto.secret` e o bloco `hub` (`url` e `secret` = o `HUB_SECRET` do Hub). Arquivo fora do git.
3. `hub/.env` (a partir de `hub/.env.example`) com `HUB_SECRET`. Fora do git.
4. `npm install` em `hub/`, `yukon-server/` e `yukon/`.
5. Conta de teste: `cd yukon-server && npx babel-node utils/dev-user.js <nome 4-12> <senha>` (o upstream cria contas por PHP).
6. Os provedores usam o login do próprio CLI (`claude auth login`, `codex login`) ou, no jogo, o botão "Conexões" no card do pinguim.

Uso diário: `./dev.sh start` (Hub, servidor e cliente) e abrir http://localhost:8080. `./dev.sh status|logs|stop`.

A mídia do jogo não está no repositório (ver `specs/00-assets.md`); sem ela partes da interface aparecem sem arte. Specs em `specs/` (processo SDD).

Teste de fumaça ao vivo (com tudo no ar): `cd yukon-server && node test/smoke-live.mjs`. Faz login, adota um puffle descartável com bot, confere Hub, eventos, token do terminal, renomear/trocar papel e aposentar. Hub: `cd hub && npm test`. Servidor: `cd yukon-server && node --test "test/**/*.test.mjs"`.
Compilação do cliente sem subir nada: `cd yukon && npx webpack --mode development --output-path /tmp/yk-build` (verificado em 2026-11-19: compila sem erros). Teste de fumaça com Hub+servidor temporários: `yukon-server/test/run-smoke.sh`.

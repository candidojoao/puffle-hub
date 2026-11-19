# puffle-hub

Um **escritório de IA gamificado**: o iglu do Club Penguin vira o escritório, cada **puffle é um agente de IA** (Claude Code, Codex ou Grok) e o **pinguim é você**. Em vez de terminais e abas soltas, você adota puffles, dá um papel a cada um, conversa pelo chat do jogo e acompanha o trabalho real de cada agente num terminal dentro do jogo. Uso pessoal, local, de um usuário só.

Construído sobre o [Yukon](https://github.com/wizguin/yukon) (cliente HTML5, Phaser) e o [yukon-server](https://github.com/wizguin/yukon-server), com um serviço próprio, o **Hub**, que hospeda os agentes.

## O que já funciona

| | |
|---|---|
| **Adotar um bot** | Ao adotar um puffle abre o modal "Qual bot este puffle será?": provedor, papel e pasta de trabalho. Sem bot não há adoção. |
| **Conexões** | No card do seu pinguim, botão "Conexões": status de cada provedor, login pelo próprio CLI num terminal dentro do jogo, teste de conexão e chave do Grok. |
| **Aba `</>`** | Clique na aba no topo da ficha do puffle e veja o CLI real do agente, onde você também pode digitar. Reiniciar, Parar, Configurar (nome, provedor, papel, pasta), Conversas e Aposentar. |
| **Chat `@nome`** | `@Revisor revise a função` no chat do jogo: acentos, texto longo e `@todos`. A resposta aparece num balão sobre o puffle. |
| **Bots entre si** | Um puffle pode delegar a outro (ex.: Maestro pergunta ao Revisor), com balões puffle→puffle e "conversando com X". Funciona entre provedores diferentes. |
| **Sessões** | Um CLI interativo por bot, aberto sob demanda. Sessões ociosas são encerradas e a conversa é **retomada** (Claude `--resume`, Codex `resume`); Reiniciar recomeça do zero. |

## Como funciona

```
Navegador (Yukon) ──Socket.IO──► yukon-server ──HTTP (segredo)──► Hub (127.0.0.1)
        │                          │  MariaDB (puffles, pet_bots)      ├─ um pty por bot (claude / codex)
        └────── WebSocket (token de uso único) ───────────────────────►├─ REPL do Grok (API da xAI)
                  terminal do bot, login, eventos                      └─ MCP entre bots, fila por bot
```

- Tudo que chega a um bot é **injetado no terminal** dele; a resposta é capturada por **hook do CLI** (`Stop` no Claude, `notify` no Codex), nunca lendo a tela.
- O Hub só escuta em `127.0.0.1`. O segredo do Hub nunca vai ao navegador nem ao ambiente dos bots; o cliente usa tokens de uso único emitidos pelo servidor do jogo.
- Decisões e especificações: pasta [`specs/`](specs/) (processo SDD; `specs/README.md` tem a tabela de estado).

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `yukon/` | Cliente do jogo ([wizguin/yukon](https://github.com/wizguin/yukon)), via `git subtree` (branch `main`). Mudanças nossas marcadas com `puffle-hub`; UI nova em `src/engine/hubui/`. Licença MIT original em `yukon/LICENSE`. |
| `yukon-server/` | Servidor do jogo ([wizguin/yukon-server](https://github.com/wizguin/yukon-server)), via `git subtree` (branch `master`). Plugin `Bots.js`, tabela `pet_bots`, testes em `test/`. Licença MIT original em `yukon-server/LICENSE`. |
| `hub/` | Serviço Node 22 (ESM): fila e sessões dos bots, hooks, MCP, login dos provedores. `npm test` (74 testes). |
| `specs/` | Especificações, decisões e estado de cada módulo. |
| `dev.sh` | Sobe/derruba Hub, servidor e cliente. |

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

**No Windows (sem abrir o Ubuntu):** duplo clique em `iniciar.cmd` (sobe tudo no WSL, espera o jogo ficar pronto e abre http://localhost:8080 no navegador) e `parar.cmd` para derrubar. Os `.cmd` assumem a distro `Ubuntu-24.04` e a pasta `~/HUGE PROJECT/puffle-hub`; ajuste se mudar. O MariaDB precisa estar rodando (`sudo service mariadb start`). O `start` funciona a partir do `wsl.exe` porque cada serviço se separa da sessão com `setsid -f` e recebe um stdin aberto (sem isso o servidor e o cliente morriam quando a sessão do `wsl.exe` terminava).

A mídia do jogo não está no repositório (ver `specs/00-assets.md`); sem ela partes da interface aparecem sem arte. Specs em `specs/` (processo SDD).

Teste de fumaça ao vivo (com tudo no ar): `cd yukon-server && node test/smoke-live.mjs`. Faz login, adota um puffle descartável com bot, confere Hub, eventos, token do terminal, renomear/trocar papel e aposentar. Hub: `cd hub && npm test`. Servidor: `cd yukon-server && node --test "test/**/*.test.mjs"`.
Compilação do cliente sem subir nada: `cd yukon && npx webpack --mode development --output-path /tmp/yk-build` (verificado em 2026-11-19: compila sem erros). Teste de fumaça com Hub+servidor temporários: `yukon-server/test/run-smoke.sh`.

## Se o Grok não responde

1. Clique no seu pinguim → **Conexões**. Se o Grok aparece como "não configurado", **a chave não foi salva**: cole a chave da xAI no campo e clique em **Salvar** (o status deve virar "conectado").
2. Confira no Ubuntu, sem mostrar a chave: `ls -l ~/.config/puffle-hub/connections.json`. Se o arquivo não existe, nenhuma chave chegou ao Hub.
3. Se existe e o Grok ainda falha, abra a aba `</>` do puffle: o erro da xAI aparece lá (ex.: `HTTP 401` = chave recusada; `HTTP 404` = modelo inexistente, ajuste `XAI_MODEL` em `hub/.env`).
4. A chave fica só no Hub (arquivo `0600` fora do repositório); nunca no jogo, no banco ou nos logs.

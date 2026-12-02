# Puffle Hub

**Um escritório de IA gamificado.** O iglu do Club Penguin vira o escritório, cada **puffle é um agente de IA** (Claude Code, Codex ou Grok) e o **pinguim é você**. Em vez de terminais e abas soltas, você adota puffles, dá um papel a cada um, conversa pelo chat do jogo e acompanha o trabalho real de cada agente num terminal dentro do jogo. Uso pessoal, local, de um usuário só.

> **EN:** a local, single-user "gamified AI office". Each puffle is an AI agent (Claude Code, Codex or Grok CLI/API); chat with them from the in-game chat (`@name ...`), watch their real terminal inside the game, and see them dance while they work. Built on the open-source [Yukon](https://github.com/wizguin/yukon) client/server. **No game assets are included** (see [Aviso legal](#aviso-legal)).

Construído sobre o [Yukon](https://github.com/wizguin/yukon) (cliente HTML5, Phaser) e o [yukon-server](https://github.com/wizguin/yukon-server), com um serviço próprio, o **Hub**, que hospeda os agentes.

## O que ele faz

| | |
|---|---|
| **Adotar um bot** | Ao adotar um puffle abre o modal "Qual bot este puffle será?": provedor, papel e pasta de trabalho. Sem bot não há adoção. Caminhos do Windows colados no campo são convertidos para o WSL. |
| **Conexões** | No card do seu pinguim, botão "Conexões": status de cada provedor, login pelo próprio CLI num terminal dentro do jogo, teste de conexão e chave da xAI (Grok). |
| **Aba `</>`** | Na ficha do puffle, o CLI real do agente, onde você também pode digitar. Reiniciar, Parar, Configurar (nome, provedor, papel, pasta, chapéu), Conversas e Aposentar. |
| **Chat `@nome`** | `@Revisor revise a função` no chat do jogo (acentos, texto longo, `@todos`). O seu prompt aparece inteiro no balão do pinguim, em partes. |
| **Trabalhando e dançando** | Enquanto o agente trabalha, o puffle mostra "Trabalhando…" e dança; ao terminar, para. |
| **Bots entre si** | Um puffle pode delegar a outro (ex.: Maestro pergunta ao Revisor), mesmo entre provedores diferentes, via servidor MCP do Hub. |
| **Sessões** | Um CLI interativo por bot, aberto sob demanda. Sessões ociosas são encerradas e a conversa é **retomada** (Claude `--resume`, Codex `resume`). |
| **Personalização** | Guarda-roupa do pinguim, chapéus de puffle desenhados em código, renomear, trocar de bot e aposentar. |
| **Atalhos** | **D** dança, **S** senta virado para o mouse, **W** acena, **T** joga bola de neve (ignorados enquanto você digita). |

## Como funciona

```
Navegador (Yukon) ──Socket.IO──► yukon-server ──HTTP (segredo)──► Hub (127.0.0.1)
        │                          │  MariaDB (puffles, pet_bots)      ├─ um pty por bot (claude / codex)
        └────── WebSocket (token de uso único) ───────────────────────►├─ REPL do Grok (API da xAI)
                  terminal do bot, login, eventos                      └─ MCP entre bots, fila por bot
```

- Tudo que chega a um bot é **injetado no terminal** dele; a resposta é capturada por **hook do CLI** (`Stop` no Claude, `notify` no Codex), nunca lendo a tela.
- O vínculo puffle → bot fica na tabela `pet_bots` do MariaDB; o Hub guarda só sessões e conexões.
- O Hub só escuta em `127.0.0.1`. O segredo do Hub nunca vai ao navegador nem ao ambiente dos bots; o cliente usa tokens de uso único emitidos pelo servidor do jogo.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `yukon/` | Cliente do jogo ([wizguin/yukon](https://github.com/wizguin/yukon)), via `git subtree`. Mudanças nossas marcadas com `puffle-hub`; UI nova em `src/engine/hubui/`. Licença MIT original em `yukon/LICENSE`. |
| `yukon-server/` | Servidor do jogo ([wizguin/yukon-server](https://github.com/wizguin/yukon-server)), via `git subtree`. Plugin `Bots.js`, tabela `pet_bots`, testes em `test/`. Licença MIT original em `yukon-server/LICENSE`. |
| `hub/` | Serviço Node 22 (ESM): fila e sessões dos bots, hooks, MCP, login dos provedores. |
| `dev.sh`, `iniciar.cmd`, `parar.cmd` | Sobe/derruba Hub, servidor e cliente (Linux/WSL e atalhos para Windows). |

## Instalação (quem for clonar)

**Requisitos:** Windows 11 com WSL2 (Ubuntu 24.04) ou Linux; Node.js 22+; MariaDB/MySQL; um navegador moderno. Provedores (todos opcionais, use os que tiver): [Claude Code](https://docs.anthropic.com/claude-code) e [Codex CLI](https://github.com/openai/codex) já instalados e acessíveis, e/ou uma chave da API da xAI para o Grok.

1. **Clone** e entre na pasta. Se o caminho tiver espaços, use sempre aspas.
   ```sh
   git clone https://github.com/candidojoao/puffle-hub.git && cd puffle-hub
   ```

2. **Mídia do jogo (obrigatório e não incluído).** Este repositório **não** contém imagens, sons, fontes nem qualquer arte do jogo. O cliente só roda se você colocar a sua própria cópia, obtida por sua conta e responsabilidade, em `yukon/assets/` (o README do Yukon descreve o formato: *"Merge contents of assets into the assets folder"*): atlas Phaser (PNG/WebP + JSON), `*-pack.json` por cena e `crumbs.json` em `yukon/assets/media/`. Depois: `cd yukon && npm run build-crumbs` se for alterar os crumbs. Itens sem arte local são ocultados em vez de quebrar a tela.
   - *Opcional:* a tela inicial usa `yukon/assets/branding/` (`start-bg.jpg`, `logo.png`, `favicon.png`, `favicon-32.png`, `apple-touch-icon.png`) se você colocar os seus; sem eles aparece a tela original do jogo.

3. **Banco de dados (MariaDB).**
   ```sh
   sudo apt install -y mariadb-server && sudo service mariadb start
   sudo mariadb -e "CREATE DATABASE puffle_hub; CREATE USER 'puffle_hub'@'localhost' IDENTIFIED BY 'TROQUE_ESTA_SENHA'; GRANT ALL ON puffle_hub.* TO 'puffle_hub'@'localhost';"
   mariadb -u puffle_hub -p puffle_hub < yukon-server/yukon.sql
   mariadb -u puffle_hub -p puffle_hub < yukon-server/migrations/pet_bots.sql
   ```

4. **Servidor do jogo.** Copie `yukon-server/config/config_example.json` para `yukon-server/config/config.json` (ignorado pelo git) e preencha: dados do banco (`database`), `crypto.secret` (gere com `cd yukon-server && npm run secret-gen`) e o bloco `hub` (`url`: `http://127.0.0.1:7070`, `secret`: o mesmo valor de `HUB_SECRET` do próximo passo). **Não deixe a senha de exemplo (`password`).**

5. **Hub.** Copie `hub/.env.example` para `hub/.env` (ignorado pelo git) e defina `HUB_SECRET` com um valor longo e aleatório (**mínimo 16 caracteres**; o Hub se recusa a subir sem isso), por exemplo `openssl rand -hex 32`. `CLAUDE_BIN` e `CODEX_BIN` só são necessários se os CLIs não estiverem no `PATH`.

6. **Dependências.**
   ```sh
   (cd hub && npm install) && (cd yukon-server && npm install) && (cd yukon && npm install)
   ```

7. **Conta de teste** (o upstream cria contas por PHP; aqui há um script):
   ```sh
   cd yukon-server && npx babel-node utils/dev-user.js <nome 4-12 letras> <senha>
   # opcional: libera todos os itens que tiverem arte local
   npx babel-node utils/dev-items.js <nome>
   ```

8. **Suba tudo e entre.**
   ```sh
   ./dev.sh start        # Hub, servidor do jogo e cliente (./dev.sh status | logs | stop)
   ```
   Abra <http://localhost:8080>, entre com a conta criada, vá à loja de puffles e adote. No card do seu pinguim, **Conexões** mostra e testa os provedores: Claude Code e Codex usam o login do próprio CLI (`claude auth login`, `codex login`, ou o botão **Entrar** no jogo); o Grok usa uma chave da xAI salva só no Hub (`~/.config/puffle-hub/`, arquivo `0600`).

**No Windows (sem abrir o Ubuntu):** `iniciar.cmd` sobe tudo no WSL, espera o jogo ficar pronto e abre o navegador; `parar.cmd` derruba. Os `.cmd` assumem a distro `Ubuntu-24.04` e a pasta `~/HUGE PROJECT/puffle-hub`: **edite as duas linhas `wsl.exe` para o seu caso**. O MariaDB precisa estar rodando (`sudo service mariadb start`).

## Testes

```sh
cd hub && npm test                                   # 83 testes
cd yukon-server && node --test "test/**/*.test.mjs"  # 11 testes
cd yukon-server && node test/smoke-live.mjs          # com tudo no ar: login, adoção com bot, terminal, aposentar
cd yukon && npx webpack --mode development --output-path /tmp/yk-build   # compila o cliente sem subir nada
```

## Segurança

- **Uso local.** O Hub executa shells reais (os CLIs dos bots). Ele escuta **somente em `127.0.0.1`**: nunca exponha `7070` (nem o servidor do jogo) à rede ou à internet.
- Servidor do jogo → Hub: segredo compartilhado (`X-Hub-Secret`, comparação em tempo constante). Navegador → Hub: token de uso único emitido pelo servidor do jogo, com checagem de `Origin` (`ALLOWED_ORIGINS`).
- Chaves de API ficam **só** no Hub, fora do repositório, do banco do jogo e dos logs. Nunca commite `hub/.env`, `yukon-server/config/config.json` nem a mídia (estão no `.gitignore`).
- Cada bot roda com as permissões do seu usuário e na pasta de trabalho que você escolher: escolha com cuidado o que cada agente pode tocar.
- Aviso sobre dependências: `npm audit` no `yukon-server` ainda lista 4 avisos herdados (`pm2`/`ws` e `sequelize`/`uuid`) que não afetam o uso local; `hub` e `yukon` estão com 0.

## Se algo não funciona

- **"O Hub recusou…" ao adotar:** o Hub não aceita dois bots com o mesmo nome para o mesmo dono. Use nomes diferentes e recarregue a página (F5).
- **Adoção desabilitada:** o botão "Adotar" explica o que falta; o diretório de trabalho precisa ser um caminho Linux (`/home/...`) ou um caminho do Windows, que é convertido.
- **O Grok não responde:** em **Conexões** o Grok deve estar "conectado". Se não, cole a chave e clique em Salvar. Se existe e ainda falha, abra a aba `</>` do puffle: o erro da xAI aparece lá (`HTTP 401` = chave recusada; `HTTP 404` = modelo inexistente, ajuste `XAI_MODEL` em `hub/.env`).
- **"A conexão foi perdida":** costuma ser a mesma conta aberta em duas abas/sessões. Feche a outra e recarregue.
- **Puffles apagados direto no banco voltam:** o servidor guarda os puffles na memória enquanto a sessão está aberta. Pare o servidor (`./dev.sh stop`) antes de mexer no banco.

## Atualizando o Yukon a partir do upstream

```sh
git subtree pull --prefix=yukon https://github.com/wizguin/yukon main
git subtree pull --prefix=yukon-server https://github.com/wizguin/yukon-server master
```

## Aviso legal

Este é um **projeto de fã, sem fins lucrativos e sem qualquer afiliação, apoio ou aprovação da Disney** ou de qualquer detentor de direitos de Club Penguin. *Club Penguin*, seus personagens (incluindo os puffles) e a arte do jogo são marcas e propriedade de seus respectivos titulares. Este repositório **não contém nem distribui** imagens, sons, fontes ou outros arquivos do jogo: apenas código. Quem usa o projeto é o único responsável pela mídia que colocar em `yukon/assets/`. Se você é titular de direitos e quer a remoção de algo, abra uma issue.

## Licença e créditos

Código do Puffle Hub (pasta `hub/` e as modificações marcadas com `puffle-hub`): [MIT](LICENSE). Avisos de terceiros em [NOTICE.md](NOTICE.md). O cliente e o servidor do jogo derivam do [Yukon](https://github.com/wizguin/yukon) e do [yukon-server](https://github.com/wizguin/yukon-server) de **wizguin** (MIT, avisos mantidos em `yukon/LICENSE` e `yukon-server/LICENSE`). Também usamos [Phaser](https://phaser.io/), [xterm.js](https://xtermjs.org/) e [`@lydell/node-pty`](https://github.com/lydell/node-pty).

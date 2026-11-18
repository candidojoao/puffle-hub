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

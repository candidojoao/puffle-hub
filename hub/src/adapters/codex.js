import { execFile } from 'node:child_process'
import * as pty from '@lydell/node-pty'
import { config } from '../config.js'
import { CODEX_NOTIFY_SCRIPT } from '../launch.js'

export const provider = 'codex'
export const kind = 'pty'
export const useUps = false // o Codex só avisa o fim do turno (notify); sem prompt_id
// O Codex não tem hook de "pronto": a sessão é considerada pronta após este atraso (limitação conhecida).
export const readyDelayMs = () => config.codexReadyDelayMs

const toml = value => JSON.stringify(value) // strings/arrays JSON são TOML válido

/** Argumentos do TUI do Codex (D1). Sem CODEX_HOME por bot: o login fica em ~/.codex/auth.json. */
export function ptyArgs(bot, launch = {}) {
    const args = ['-c', `notify=${toml([process.execPath, CODEX_NOTIFY_SCRIPT])}`]
    if (bot.config?.model) args.push('-m', String(bot.config.model))
    if (launch.mcpUrl) {
        args.push(
            '-c', `mcp_servers.puffle-hub.url=${toml(launch.mcpUrl)}`,
            '-c', `mcp_servers.puffle-hub.bearer_token_env_var=${toml('HUB_MCP_TOKEN')}`
        )
    }
    return args
}

export function startPty(bot, { cols = 100, rows = 30 } = {}, launch = {}) {
    return pty.spawn(config.codexBin, ptyArgs(bot, launch), {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: bot.workdir || process.env.HOME,
        env: launch.env ?? { ...process.env, TERM: 'xterm-256color' }
    })
}

/** Login do Codex: o fluxo do próprio CLI (mostra a URL/código no terminal). */
export const loginCommand = () => ({ bin: config.codexBin, args: ['login'] })

/** Autenticado? Só o resultado do `codex login status`; o conteúdo de ~/.codex nunca é lido. */
export function authStatus() {
    return new Promise(resolve => {
        execFile(config.codexBin, ['login', 'status'], { timeout: 15000 }, (error, stdout, stderr) => {
            const text = `${stdout}${stderr}`
            resolve({ loggedIn: !error && !/not logged|logged out|não est/i.test(text) })
        })
    })
}

/**
 * Teste profundo: logado não basta (a conta pode rejeitar o modelo, `model_not_found`). Roda uma execução mínima.
 * Só em ação explícita do usuário ("testar conexão"): gasta uma chamada de modelo.
 */
export function modelCheck(timeoutMs = 90000) {
    const args = ['exec', '--skip-git-repo-check', ...(config.codexModel ? ['-m', config.codexModel] : []), 'responda apenas: ok']
    return new Promise(resolve => {
        execFile(config.codexBin, args, { timeout: timeoutMs, cwd: process.env.HOME }, (error, stdout, stderr) => {
            const text = `${stdout}${stderr}`
            if (/model_not_found|does not exist|not supported/i.test(text)) {
                return resolve({ ok: false, detail: 'logado, mas sem modelo utilizável: a conta rejeitou o modelo (defina CODEX_MODEL ou escolha outro)' })
            }
            if (error) return resolve({ ok: false, detail: error.killed ? 'o teste do modelo demorou demais' : 'o teste do modelo falhou' })
            resolve({ ok: true, detail: 'modelo respondeu' })
        })
    })
}

export function healthCheck() {
    return new Promise(resolve => {
        execFile(config.codexBin, ['--version'], { timeout: 10000 }, (error, stdout) => {
            resolve(error ? { ok: false, detail: 'CLI não encontrado' } : { ok: true, detail: stdout.toString().trim() })
        })
    })
}

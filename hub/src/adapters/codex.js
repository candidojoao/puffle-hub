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

export function healthCheck() {
    return new Promise(resolve => {
        execFile(config.codexBin, ['--version'], { timeout: 10000 }, (error, stdout) => {
            resolve(error ? { ok: false, detail: 'CLI não encontrado' } : { ok: true, detail: stdout.toString().trim() })
        })
    })
}

import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'

const HOOK_SCRIPT = fileURLToPath(new URL('../hooks/claude-hook.mjs', import.meta.url))
export const CODEX_NOTIFY_SCRIPT = fileURLToPath(new URL('../hooks/codex-notify.mjs', import.meta.url))

export function cacheDir() {
    const dir = join(homedir(), '.cache', 'puffle-hub')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    return dir
}

/** Variáveis do pty do bot para os hooks. O HUB_SECRET NUNCA entra aqui (D1). */
export function hookEnv(bot) {
    return {
        HUB_HOOK_URL: `http://${config.host}:${config.port}/hooks/${bot.petId}`,
        HUB_HOOK_TOKEN: bot.hookToken,
        // O cliente MCP do Claude precisa esperar mais que um turno do bot destino (confirmar o nome na doc).
        MCP_TOOL_TIMEOUT: String(config.turnTimeoutMs + 60_000)
    }
}

/** Ambiente de um pty qualquer: herda o do Hub, mas SEM segredos (o CLI roda comandos de shell). */
export function cleanEnv() {
    const env = { ...process.env, TERM: 'xterm-256color' }
    for (const key of Object.keys(env)) {
        if (/^HUB_SECRET$/.test(key) || /(SECRET|API_KEY|TOKEN|PASSWORD)/i.test(key)) delete env[key]
    }
    return env
}

/** Ambiente do pty do bot: o limpo + as variáveis dos hooks. */
export function ptyEnv(bot, extra = {}) {
    return { ...cleanEnv(), ...hookEnv(bot), ...extra }
}

/** settings.json por bot (0600) com os hooks SessionStart, UserPromptSubmit e Stop. */
export function writeBotSettings(bot) {
    const command = `"${process.execPath}" "${HOOK_SCRIPT}"` // caminhos absolutos e entre aspas (o repo tem espaço)
    const hook = [{ hooks: [{ type: 'command', command }] }]
    const file = join(cacheDir(), `settings-${bot.petId}.json`)
    writeFileSync(file, JSON.stringify({ hooks: { SessionStart: hook, UserPromptSubmit: hook, Stop: hook } }, null, 2), { mode: 0o600 })
    return file
}

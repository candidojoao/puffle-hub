import { execFile } from 'node:child_process'
import * as pty from '@lydell/node-pty'
import { config } from '../config.js'

export const provider = 'claude-code'
export const kind = 'pty'

const MCP_TOOLS = ['listar_bots', 'enviar_para_bot', 'ler_saida'].map(t => `mcp__puffle-hub__${t}`)

export const useUps = true // o Claude Code emite UserPromptSubmit/Stop com prompt_id

/** Argumentos do CLI interativo (D1). As flags variádicas vão por último. */
export function ptyArgs(bot, launch = {}) {
    const args = []
    if (bot.sessionId) args.push('--resume', bot.sessionId) // retoma a conversa anterior deste bot
    if (launch.settingsPath) args.push('--settings', launch.settingsPath)
    if (bot.config?.model) args.push('--model', String(bot.config.model))
    if (bot.config?.permissionMode) args.push('--permission-mode', String(bot.config.permissionMode))
    if (launch.systemPrompt) args.push('--append-system-prompt', launch.systemPrompt)
    if (launch.mcpConfigPath) {
        args.push('--strict-mcp-config', '--mcp-config', launch.mcpConfigPath, '--allowedTools', ...MCP_TOOLS)
    }
    return args
}

/** Cria o pty interativo do Claude Code no workdir do bot. */
export function startPty(bot, { cols = 100, rows = 30 } = {}, launch = {}) {
    return pty.spawn(config.claudeBin, ptyArgs(bot, launch), {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: bot.workdir || process.env.HOME,
        env: launch.env ?? { ...process.env, TERM: 'xterm-256color' }
    })
}

/** Resposta curta: primeira frase ou até 120 caracteres, em limite de palavra. */
export function shorten(text, max = 120) {
    const clean = String(text).replace(/\s+/g, ' ').trim()
    const sentence = clean.match(/^.*?[.!?](\s|$)/)?.[0]?.trim() || clean
    if (sentence.length <= max) return sentence
    const cut = sentence.slice(0, max)
    return cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).trim() + '…'
}

function exec(args, bot) {
    return new Promise((resolve, reject) => {
        execFile(config.claudeBin, args, {
            cwd: bot.workdir || process.env.HOME,
            timeout: config.headlessTimeoutMs,
            maxBuffer: 20 * 1024 * 1024
        }, (error, stdout, stderr) => {
            if (error) return reject(new Error((stderr || error.message).toString().slice(0, 500)))
            resolve(stdout)
        })
    })
}

/**
 * Modo headless (decisão #2): `claude -p <texto> --output-format json`.
 * opts.mcpConfigPath liga o servidor MCP do Hub (F8); opts.systemPrompt dá identidade ao bot.
 * Mantém a conversa em `bot.sessionId` (--resume).
 */
export async function runHeadless(bot, text, opts = {}) {
    const build = resume => {
        // O texto vem logo após -p; flags variádicas (--mcp-config, --allowedTools) ficam depois.
        const args = ['-p', text, '--output-format', 'json']
        if (bot.config?.model) args.push('--model', String(bot.config.model))
        if (opts.systemPrompt) args.push('--append-system-prompt', opts.systemPrompt)
        if (resume && bot.sessionId) args.push('--resume', bot.sessionId)
        if (opts.mcpConfigPath) {
            args.push('--strict-mcp-config', '--mcp-config', opts.mcpConfigPath, '--allowedTools', ...MCP_TOOLS)
        }
        return args
    }

    let stdout
    try {
        stdout = await exec(build(true), bot)
    } catch (error) {
        if (!bot.sessionId) throw error
        bot.sessionId = null // sessão antiga inválida: recomeça uma nova
        stdout = await exec(build(false), bot)
    }
    try {
        const out = JSON.parse(stdout)
        if (out.session_id) bot.sessionId = out.session_id
        const full = String(out.result ?? '')
        return { short: shorten(full), full }
    } catch {
        return { short: shorten(stdout), full: stdout.toString() }
    }
}

/** Login do Claude Code: o fluxo do próprio CLI. */
export const loginCommand = () => ({ bin: config.claudeBin, args: ['auth', 'login'] })

/** Autenticado? Só lê o resultado do `claude auth status`; e-mail/organização NUNCA saem daqui. */
export function authStatus() {
    return new Promise(resolve => {
        execFile(config.claudeBin, ['auth', 'status'], { timeout: 15000 }, (_error, stdout) => {
            try { resolve({ loggedIn: JSON.parse(String(stdout)).loggedIn === true }) } catch { resolve({ loggedIn: false }) }
        })
    })
}

export function healthCheck() {
    return new Promise(resolve => {
        execFile(config.claudeBin, ['--version'], { timeout: 10000 }, (error, stdout) => {
            resolve(error ? { ok: false, detail: 'CLI não encontrado' } : { ok: true, detail: stdout.toString().trim() })
        })
    })
}

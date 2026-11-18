import { execFile } from 'node:child_process'
import * as pty from '@lydell/node-pty'
import { config } from '../config.js'

export const provider = 'claude-code'
export const kind = 'pty'

/** Cria o pty interativo do Claude Code no workdir do bot. */
export function startPty(bot, { cols = 100, rows = 30 } = {}) {
    return pty.spawn(config.claudeBin, [], {
        name: 'xterm-256color',
        cols,
        rows,
        cwd: bot.workdir || process.env.HOME,
        env: { ...process.env, TERM: 'xterm-256color' }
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

/** Modo headless (decisão #2): `claude -p <texto> --output-format json`. */
export function runHeadless(bot, text) {
    const args = ['-p', text, '--output-format', 'json']
    if (bot.config?.model) args.push('--model', String(bot.config.model))
    return new Promise((resolve, reject) => {
        execFile(config.claudeBin, args, {
            cwd: bot.workdir || process.env.HOME,
            timeout: config.headlessTimeoutMs,
            maxBuffer: 20 * 1024 * 1024
        }, (error, stdout, stderr) => {
            if (error) return reject(new Error((stderr || error.message).toString().slice(0, 500)))
            try {
                const out = JSON.parse(stdout)
                const full = String(out.result ?? '')
                resolve({ short: shorten(full), full })
            } catch {
                resolve({ short: shorten(stdout), full: stdout.toString() })
            }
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

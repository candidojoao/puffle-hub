import { execFile, spawn } from 'node:child_process'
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
    // modelo do bot > CODEX_MODEL do Hub > padrão do CLI (que pode ser rejeitado pela conta: ver `codex debug models`)
    const model = bot.config?.model || config.codexModel
    if (model) args.push('-m', String(model))
    if (launch.mcpUrl) {
        args.push(
            '-c', `mcp_servers.puffle-hub.url=${toml(launch.mcpUrl)}`,
            '-c', `mcp_servers.puffle-hub.bearer_token_env_var=${toml('HUB_MCP_TOKEN')}`
        )
    }
    // Retoma a conversa anterior deste bot: `codex resume [OPÇÕES] <id>` (as opções -c/-m valem também para o resume)
    if (bot.sessionId) return ['resume', ...args, bot.sessionId]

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
export function modelCheck(timeoutMs = 90000, model = config.codexModel) {
    const args = ['exec', '--skip-git-repo-check', ...(model ? ['-m', model] : []), 'responda apenas: ok']
    return new Promise(resolve => {
        let text = ''
        let done = false
        const child = spawn(config.codexBin, args, { cwd: process.env.HOME, stdio: ['ignore', 'pipe', 'pipe'] })
        const finish = result => {
            if (done) return
            done = true
            clearTimeout(timer)
            try { child.kill('SIGKILL') } catch {}
            resolve(result)
        }
        // O Codex imprime o erro mas NÃO encerra sozinho (fica tentando): detecta no texto e mata na hora.
        const onData = chunk => {
            text += chunk.toString('utf8')
            if (/model_not_found|does not exist|is not supported/i.test(text)) {
                finish({ ok: false, detail: 'logado, mas sem modelo utilizável: a conta rejeitou o modelo (defina CODEX_MODEL ou escolha outro)' })
            }
        }
        child.stdout.on('data', onData)
        child.stderr.on('data', onData)
        child.on('error', () => finish({ ok: false, detail: 'CLI não encontrado: instale o CLI deste provedor' }))
        child.on('close', code => finish(code === 0 ? { ok: true, detail: 'modelo respondeu' } : { ok: false, detail: 'o teste do modelo falhou' }))
        const timer = setTimeout(() => finish({ ok: false, detail: 'o teste do modelo demorou demais' }), timeoutMs)
    })
}

export function healthCheck() {
    return new Promise(resolve => {
        execFile(config.codexBin, ['--version'], { timeout: 10000 }, (error, stdout) => {
            resolve(error ? { ok: false, detail: 'CLI não encontrado' } : { ok: true, detail: stdout.toString().trim() })
        })
    })
}

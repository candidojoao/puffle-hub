import { EventEmitter } from 'node:events'
import { homedir } from 'node:os'
import * as pty from '@lydell/node-pty'
import { config } from './config.js'
import { cleanEnv } from './launch.js'

/**
 * Login dos provedores (F1): abre um pty com o COMANDO DE LOGIN DO PRÓPRIO CLI e o expõe no terminal do
 * jogo (mesmo WS dos bots, em /login/:provider). O Hub não reimplementa autenticação: a credencial fica no
 * armazenamento do CLI. O ambiente do pty não tem segredos do Hub. Ao terminar, roda o health-check.
 * Emite: output {provider, chunk} · connection {provider, status, ...} (resultado do health-check).
 */
export class LoginManager extends EventEmitter {
    constructor(adapters, checker) {
        super()
        this.adapters = adapters
        this.checker = checker
        this.sessions = new Map() // provider -> { pty, scrollback }
    }

    has(provider) {
        return this.sessions.has(provider)
    }

    start(provider, { cols = 100, rows = 30 } = {}) {
        const adapter = this.adapters[provider]
        if (!adapter) throw Object.assign(new Error(`provedor ${provider} ainda não implementado`), { status: 501 })
        if (typeof adapter.loginCommand !== 'function') {
            throw Object.assign(new Error('este provedor não tem login por CLI (use a chave de API)'), { status: 400 })
        }
        if (this.sessions.has(provider)) return this.sessions.get(provider)

        const { bin, args } = adapter.loginCommand()
        const session = { pty: null, scrollback: '' }
        try {
            session.pty = pty.spawn(bin, args, { name: 'xterm-256color', cols, rows, cwd: homedir(), env: cleanEnv() })
        } catch {
            throw Object.assign(new Error('CLI não encontrado: instale o CLI deste provedor'), { status: 503 })
        }
        this.sessions.set(provider, session)
        session.pty.onData(chunk => {
            session.scrollback += chunk
            if (session.scrollback.length > config.scrollbackBytes) session.scrollback = session.scrollback.slice(-config.scrollbackBytes)
            this.emit('output', { provider, chunk })
        })
        session.pty.onExit(() => {
            if (this.sessions.get(provider) !== session) return
            this.sessions.delete(provider)
            this.checker.check(provider).then(r => this.emit('connection', r), () => {})
        })
        return session
    }

    write(provider, data) {
        this.sessions.get(provider)?.pty.write(data)
    }

    resize(provider, cols, rows) {
        const s = this.sessions.get(provider)
        if (s && cols > 0 && rows > 0) s.pty.resize(cols, rows)
    }

    scrollback(provider) {
        return this.sessions.get(provider)?.scrollback ?? ''
    }

    stop(provider) {
        const s = this.sessions.get(provider)
        if (!s) return
        try { s.pty.kill('SIGTERM') } catch {}
    }

    stopAll() {
        for (const p of [...this.sessions.keys()]) this.stop(p)
    }
}

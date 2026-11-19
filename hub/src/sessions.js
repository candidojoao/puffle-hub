import { EventEmitter } from 'node:events'
import { config } from './config.js'
import * as claude from './adapters/claude-code.js'

const defaultAdapters = { 'claude-code': claude }

/** Uma sessão pty por bot (petId), criada sob demanda. Emite: output, status, reply. */
export class SessionManager extends EventEmitter {
    constructor(registry) {
        super()
        this.registry = registry
        this.adapters = { ...defaultAdapters } // instância própria: testes podem trocar por um adapter falso
        this.sessions = new Map() // petId -> { pty, scrollback }
    }

    setStatus(petId, status) {
        const bot = this.registry.get(petId)
        if (!bot) return
        bot.status = status
        this.emit('status', { petId: Number(petId), status })
    }

    /** Evento de hook de um CLI (já autenticado pelo token do bot). A fila de turnos é ligada na etapa seguinte. */
    hook(petId, payload) {
        this.emit('hook', { petId: Number(petId), ...payload })
    }

    has(petId) {
        return this.sessions.has(Number(petId))
    }

    /** Inicia (ou reaproveita) o pty do bot. */
    start(petId, size) {
        petId = Number(petId)
        const bot = this.registry.get(petId)
        if (!bot) throw new Error('bot não encontrado')
        const adapter = this.adapters[bot.provider]
        if (!adapter) throw Object.assign(new Error(`provedor ${bot.provider} ainda não implementado`), { status: 501 })
        if (this.sessions.has(petId)) return this.sessions.get(petId)

        const session = { pty: null, scrollback: '' }
        try {
            session.pty = adapter.startPty(bot, size)
        } catch (error) {
            this.setStatus(petId, 'error')
            throw error
        }
        this.sessions.set(petId, session)
        this.setStatus(petId, 'idle')

        session.pty.onData(chunk => {
            session.scrollback += chunk
            if (session.scrollback.length > config.scrollbackBytes) {
                session.scrollback = session.scrollback.slice(-config.scrollbackBytes)
            }
            this.emit('output', { petId, chunk })
        })
        session.pty.onExit(() => {
            this.sessions.delete(petId)
            this.setStatus(petId, 'stopped')
        })
        return session
    }

    write(petId, data) {
        this.sessions.get(Number(petId))?.pty.write(data)
    }

    resize(petId, cols, rows) {
        const s = this.sessions.get(Number(petId))
        if (s && cols > 0 && rows > 0) s.pty.resize(cols, rows)
    }

    stop(petId) {
        const s = this.sessions.get(Number(petId))
        if (!s) return
        const proc = s.pty
        proc.kill('SIGTERM')
        setTimeout(() => { try { proc.kill('SIGKILL') } catch {} }, 3000).unref()
    }

    restart(petId, size) {
        this.stop(petId)
        this.sessions.delete(Number(petId))
        return this.start(petId, size)
    }

    scrollback(petId) {
        return this.sessions.get(Number(petId))?.scrollback ?? ''
    }

    /** Mensagem do chat @: modo headless, em paralelo ao pty (decisão #2). */
    async message(petId, text, opts = {}) {
        petId = Number(petId)
        const bot = this.registry.get(petId)
        if (!bot) throw Object.assign(new Error('bot não encontrado'), { status: 404 })
        const adapter = this.adapters[bot.provider]
        if (!adapter) throw Object.assign(new Error(`provedor ${bot.provider} ainda não implementado`), { status: 501 })
        if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('mensagem vazia'), { status: 400 })
        if (text.length > config.maxMessage) throw Object.assign(new Error('mensagem acima do limite'), { status: 413 })
        if (bot.status === 'working') throw Object.assign(new Error('bot ocupado'), { status: 409 })

        this.setStatus(petId, 'working')
        try {
            const reply = await adapter.runHeadless(bot, text, opts)
            this.emit('reply', { petId, ...reply })
            this.setStatus(petId, this.has(petId) ? 'idle' : 'stopped')
            return reply
        } catch (error) {
            this.setStatus(petId, 'error')
            throw error
        }
    }

    stopAll() {
        for (const petId of this.sessions.keys()) this.stop(petId)
    }
}

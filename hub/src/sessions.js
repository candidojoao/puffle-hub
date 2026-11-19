import { EventEmitter } from 'node:events'
import { config } from './config.js'
import * as claude from './adapters/claude-code.js'
import * as codex from './adapters/codex.js'
import * as grok from './adapters/grok.js'
import { shorten } from './adapters/claude-code.js'
import { TurnQueue } from './turns.js'

const defaultAdapters = { 'claude-code': claude, codex, grok }
const bracketedPaste = text => `\x1b[200~${text}\x1b[201~`

/**
 * Uma sessão interativa (pty) por bot, criada sob demanda (D1). Tudo que chega ao bot é injetado
 * no pty pela fila de turnos; a resposta chega por hook (nunca lendo a tela).
 * Emite: output {petId, chunk} · status {petId, status} · reply {petId, short, full, origin} ·
 *        hook {petId, ...payload} · turn_timeout {petId, origin} · hook_drop {petId, promptId, reason}.
 */
export class SessionManager extends EventEmitter {
    constructor(registry) {
        super()
        this.registry = registry
        this.adapters = { ...defaultAdapters } // instância própria: testes podem trocar por um adapter falso
        this.sessions = new Map() // petId -> { pty, scrollback }
        this.queues = new Map() // petId -> TurnQueue
        this.queueOptions = {} // testes podem injetar timers/timeouts
        this.launchOptions = () => ({}) // o Orchestrator preenche (settings, MCP, prompt, env)
        this.viewers = new Map() // petId -> nº de terminais abertos (WebSocket) olhando a sessão
        this.stats = new Map() // petId -> métricas {turns, errors, lastMs, lastAt, contextTokens}

        if (config.sessionIdleMs > 0) {
            this.reaper = setInterval(() => this.reapIdle(), Math.min(60_000, Math.max(50, config.sessionIdleMs / 2)))
            this.reaper.unref()
        }
    }

    setStatus(petId, status) {
        const bot = this.registry.get(petId)
        if (!bot) return
        bot.status = status
        this.emit('status', { petId: Number(petId), status })
    }

    queueFor(petId, adapter) {
        petId = Number(petId)
        let q = this.queues.get(petId)
        if (q) return q
        q = new TurnQueue({
            turnTimeoutMs: config.turnTimeoutMs,
            ackTimeoutMs: config.ackTimeoutMs,
            readyTimeoutMs: config.readyTimeoutMs,
            useUps: adapter.useUps !== false,
            ...this.queueOptions
        })
        q.on('inject', entry => this.inject(petId, entry))
        q.on('status', status => this.setStatus(petId, status))
        q.on('reply', r => {
            const m = this.statsFor(petId)
            m.turns++
            m.lastAt = Date.now()
            m.lastMs = r.entry?.openedAt ? m.lastAt - r.entry.openedAt : null
            this.emit('reply', { petId, short: shorten(r.full), full: r.full, origin: r.origin })
        })
        q.on('timeout', entry => {
            this.statsFor(petId).errors++
            this.emit('turn_timeout', { petId, origin: entry.origin })
        })
        q.on('drop', d => this.emit('hook_drop', { petId, ...d }))
        this.queues.set(petId, q)
        return q
    }

    /** Escreve a mensagem no pty: bracketed paste e, depois de um pequeno atraso, o Enter separado. */
    inject(petId, entry) {
        const session = this.sessions.get(petId)
        if (!session) return
        session.lastActive = Date.now()
        session.pty.write(bracketedPaste(entry.text))
        setTimeout(() => {
            if (this.sessions.get(petId) !== session) return
            session.pty.write('\r')
            const q = this.queues.get(petId)
            if (q && !q.useUps) q.confirmInjected(entry)
        }, config.injectEnterDelayMs).unref()
    }

    /** Evento de hook de um CLI (já autenticado pelo token do bot). */
    hook(petId, payload) {
        petId = Number(petId)
        // Conversa do Claude Code: guarda o id para retomar (--resume) se a sessão for encerrada (ociosa, Parar, teto).
        if (payload?.session_id) {
            const bot = this.registry.get(petId)
            const claudeEvent = ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(payload.event)
            if (bot && ((bot.provider === 'claude-code' && claudeEvent) || (bot.provider === 'codex' && payload.event === 'codex-notify'))) {
                bot.sessionId = payload.session_id
            }
        }
        this.emit('hook', { petId, ...payload })
        if (['Stop', 'codex-notify'].includes(payload?.event) && Number.isFinite(payload.context_tokens)) {
            const m = this.statsFor(petId)
            m.contextTokens = payload.context_tokens
            if (Number.isFinite(payload.context_window)) m.contextWindow = payload.context_window // o Codex informa a janela do modelo
        }
        const q = this.queues.get(petId)
        if (!q) return
        switch (payload?.event) {
            case 'SessionStart': return q.onReady()
            case 'UserPromptSubmit': return q.onPromptSubmit(payload.prompt_id ?? null, payload.prompt ?? '')
            case 'Stop': return q.onStop(payload.prompt_id ?? null, payload.last_assistant_message ?? '')
            case 'codex-notify': return q.onStop(null, payload.last_assistant_message ?? '')
        }
    }

    has(petId) {
        return this.sessions.has(Number(petId))
    }

    statsFor(petId) {
        petId = Number(petId)
        if (!this.stats.has(petId)) this.stats.set(petId, { turns: 0, errors: 0, lastMs: null, lastAt: null, contextTokens: null })
        return this.stats.get(petId)
    }

    /** Métricas do bot (Fase 3): turnos, erros, duração do último turno e uso de contexto (só Claude: vem do transcript). */
    metrics(petId) {
        const m = this.statsFor(petId)
        const window = m.contextWindow ?? config.contextWindow
        const contextPct = m.contextTokens == null ? null : Math.min(100, Math.round((m.contextTokens / window) * 100))
        return { ...m, contextWindow: window, contextPct, running: this.has(petId) }
    }

    /** Terminal aberto no jogo: enquanto houver alguém olhando, a sessão não é encerrada por ociosidade. */
    viewerAttached(petId) {
        petId = Number(petId)
        this.viewers.set(petId, (this.viewers.get(petId) || 0) + 1)
        this.touch(petId)
    }

    viewerDetached(petId) {
        petId = Number(petId)
        this.viewers.set(petId, Math.max(0, (this.viewers.get(petId) || 0) - 1))
        this.touch(petId)
    }

    touch(petId) {
        const s = this.sessions.get(Number(petId))
        if (s) s.lastActive = Date.now()
    }

    /** Garante vaga para uma sessão nova: encerra a ociosa mais antiga; se todas estão ocupadas, recusa com erro claro. */
    makeRoom(petId) {
        if (!(config.maxSessions > 0) || this.sessions.size < config.maxSessions) return

        let oldest = null
        for (const [id, s] of this.sessions) {
            const q = this.queues.get(id)
            if (id === petId || this.viewers.get(id) > 0 || (q && (q.busy() || q.queue.length))) continue
            if (!oldest || s.lastActive < oldest.lastActive) oldest = { id, lastActive: s.lastActive }
        }
        if (!oldest) {
            throw Object.assign(new Error(`limite de ${config.maxSessions} sessões de bot simultâneas atingido (todas ocupadas)`), { status: 503 })
        }
        this.stop(oldest.id)
        this.sessions.delete(oldest.id) // libera a vaga já; o onExit do pty antigo é ignorado (sessão não é mais a atual)
        this.queues.get(oldest.id)?.onExit('encerrada para liberar memória (limite de sessões)')
        this.emit('evicted', { petId: oldest.id })
    }

    /** Encerra sessões ociosas (sem turno em andamento, sem fila, sem terminal aberto). Não perde nada: reabre sob demanda. */
    reapIdle(now = Date.now()) {
        for (const [petId, s] of this.sessions) {
            const q = this.queues.get(petId)
            if (this.viewers.get(petId) > 0) continue
            if (q && (q.busy() || q.queue.length)) continue
            if (now - (s.lastActive ?? now) < config.sessionIdleMs) continue
            this.stop(petId)
            this.emit('idle_stop', { petId })
        }
    }

    /** Inicia (ou reaproveita) o pty do bot. */
    start(petId, size) {
        petId = Number(petId)
        const bot = this.registry.get(petId)
        if (!bot) throw Object.assign(new Error('bot não encontrado'), { status: 404 })
        const adapter = this.adapters[bot.provider]
        if (!adapter) throw Object.assign(new Error(`provedor ${bot.provider} ainda não implementado`), { status: 501 })
        if (this.sessions.has(petId)) return this.sessions.get(petId)

        this.makeRoom(petId)

        const queue = this.queueFor(petId, adapter)
        const resumed = !!bot.sessionId // retomando uma conversa (Claude --resume / Codex resume)
        const session = { pty: null, scrollback: '', lastActive: Date.now() }
        try {
            session.pty = adapter.startPty(bot, size, this.launchOptions(bot))
        } catch (error) {
            this.setStatus(petId, 'error')
            throw error
        }
        this.sessions.set(petId, session)
        queue.attach()
        // Provedores sem hook de "pronto" (Codex): considera pronto após um atraso.
        if (typeof adapter.readyDelayMs === 'function') {
            setTimeout(() => { if (this.sessions.get(petId) === session) queue.onReady() }, adapter.readyDelayMs()).unref()
        }

        session.pty.onData(chunk => {
            session.lastActive = Date.now()
            session.scrollback += chunk
            if (session.scrollback.length > config.scrollbackBytes) {
                session.scrollback = session.scrollback.slice(-config.scrollbackBytes)
            }
            this.emit('output', { petId, chunk })
        })
        // Terminais virtuais (REPL do Grok) avisam início/fim de turno direto, sem hook HTTP.
        session.pty.onTurnStart?.(t => queue.onPromptSubmit(t.promptId, t.prompt))
        session.pty.onTurnEnd?.(t => {
            if (Number.isFinite(t.contextTokens)) {
                const m = this.statsFor(petId)
                m.contextTokens = t.contextTokens
                if (Number.isFinite(t.contextWindow)) m.contextWindow = t.contextWindow
            }
            queue.onStop(t.promptId, t.message)
        })
        session.pty.onReady?.(() => queue.onReady())
        session.pty.onExit(() => {
            if (this.sessions.get(petId) !== session) return // já substituída (restart)
            this.sessions.delete(petId)
            if (resumed && !queue.ready) bot.sessionId = null // retomada falhou: próxima abertura começa uma conversa nova
            queue.onExit('sessão do bot encerrada')
        })
        return session
    }

    write(petId, data) {
        this.touch(petId)
        this.sessions.get(Number(petId))?.pty.write(data)
        if (typeof data === 'string' && data.includes('\r')) this.queues.get(Number(petId))?.onUserEnter()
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
        petId = Number(petId)
        const old = this.sessions.get(petId)
        if (old) {
            this.sessions.delete(petId)
            this.queues.get(petId)?.onExit('sessão reiniciada')
            try { old.pty.kill('SIGTERM') } catch {}
        }
        return this.start(petId, size)
    }

    scrollback(petId) {
        return this.sessions.get(Number(petId))?.scrollback ?? ''
    }

    /**
     * Mensagem do chat @ ou de outro bot. Padrão (D1): enfileira e injeta na sessão interativa; resolve
     * com a resposta capturada pelo hook. Com HEADLESS_FALLBACK=1 usa o modo headless (`claude -p`).
     */
    async message(petId, text, opts = {}) {
        petId = Number(petId)
        const bot = this.registry.get(petId)
        if (!bot) throw Object.assign(new Error('bot não encontrado'), { status: 404 })
        const adapter = this.adapters[bot.provider]
        if (!adapter) throw Object.assign(new Error(`provedor ${bot.provider} ainda não implementado`), { status: 501 })
        if (typeof text !== 'string' || !text.trim()) throw Object.assign(new Error('mensagem vazia'), { status: 400 })
        if (text.length > config.maxMessage) throw Object.assign(new Error('mensagem acima do limite'), { status: 413 })

        if (!config.headlessFallback) {
            this.start(petId) // sob demanda; a fila espera o SessionStart (CLI pronto)
            try {
                const r = await this.queues.get(petId).enqueue(text, { origin: opts.origin || 'chat' })
                return { short: shorten(r.full), full: r.full }
            } catch (error) {
                error.status ??= /demorou/.test(error.message) ? 504 : 503
                throw error
            }
        }

        if (bot.status === 'working') throw Object.assign(new Error('bot ocupado'), { status: 409 })
        this.setStatus(petId, 'working')
        try {
            const reply = await adapter.runHeadless(bot, text, opts)
            this.emit('reply', { petId, ...reply, origin: opts.origin || 'chat' })
            this.setStatus(petId, this.has(petId) ? 'idle' : 'stopped')
            return reply
        } catch (error) {
            this.setStatus(petId, 'error')
            throw error
        }
    }

    stopAll() {
        clearInterval(this.reaper)
        for (const petId of this.sessions.keys()) this.stop(petId)
    }
}

import { EventEmitter } from 'node:events'

const NOT_READY = 'o CLI do bot não ficou pronto (há onboarding ou confirmação de pasta pendente no terminal?)'

/**
 * Fila FIFO + turnos de UM bot (D1). Módulo puro: não conhece pty nem rede.
 *
 * Fluxo (provedor com ids, ex. Claude Code `useUps: true`):
 *   enqueue → [bot pronto e livre] emite 'inject' → (hub escreve no pty) →
 *   onPromptSubmit(promptId, prompt) liga o promptId à mensagem → onStop(promptId, texto) fecha o turno.
 * Sem ids (Codex `useUps: false`): o hub chama confirmInjected(entry) após o Enter e
 *   onStop(null, texto) fecha o turno aberto mais antigo.
 *
 * Eventos: 'inject' (entry) · 'status' (status) · 'reply' ({ origin, full, promptId, entry }) ·
 *          'timeout' (entry) · 'drop' ({ promptId, reason }).
 */
export class TurnQueue extends EventEmitter {
    constructor({
        turnTimeoutMs = 600_000,
        ackTimeoutMs = 30_000,
        readyTimeoutMs = 60_000,
        maxQueue = 50,
        useUps = true,
        timers = { set: setTimeout, clear: clearTimeout }
    } = {}) {
        super()
        Object.assign(this, { turnTimeoutMs, ackTimeoutMs, readyTimeoutMs, maxQueue, useUps, timers })
        this.readyTimer = null
        this.notReadyInTime = false
        this.alive = false
        this.ready = false
        this.status = 'stopped'
        this.sticky = null // 'waiting' | 'error' até o próximo turno concluído
        this.queue = []
        this.awaiting = null // injetada, aguardando UserPromptSubmit
        this.turns = [] // turnos abertos (running | timedout), do mais antigo ao mais novo
        this.seq = 0
    }

    // ---- ciclo de vida da sessão ----
    attach() {
        this.alive = true
        this.ready = false
        this.sticky = null
        this.notReadyInTime = false
        this.clearReadyTimer()
        this.readyTimer = this.timers.set(() => this.readyTimedOut(), this.readyTimeoutMs)
        this.setStatus('idle')
    }

    /** O CLI não sinalizou "pronto" a tempo (onboarding/confiança de pasta pendentes no terminal). */
    readyTimedOut() {
        this.readyTimer = null
        if (!this.alive || this.ready) return
        this.notReadyInTime = true
        const err = new Error(NOT_READY)
        for (const e of this.queue.splice(0)) e.reject?.(err)
        this.sticky = 'error'
        this.recompute()
    }

    clearReadyTimer() {
        if (this.readyTimer) this.timers.clear(this.readyTimer)
        this.readyTimer = null
    }

    onReady() {
        if (!this.alive) return
        this.clearReadyTimer()
        this.notReadyInTime = false
        if (this.sticky === 'error' && !this.awaiting) this.sticky = null
        this.ready = true
        this.recompute()
        this.dispatch()
    }

    onExit(reason = 'sessão encerrada') {
        this.clearReadyTimer()
        this.alive = false
        this.ready = false
        const err = new Error(reason)
        for (const e of this.queue.splice(0)) e.reject?.(err)
        if (this.awaiting) { this.clear(this.awaiting); this.awaiting.reject?.(err); this.awaiting = null }
        for (const t of this.turns.splice(0)) { this.clear(t); t.reject?.(err) }
        this.sticky = null
        this.setStatus('stopped')
    }

    // ---- entrada de mensagens ----
    /** Enfileira uma mensagem (texto já com prefixo). Resolve com { full, promptId, origin } no fim do turno. */
    enqueue(text, { origin = 'chat' } = {}) {
        if (!this.alive) return Promise.reject(new Error('sessão do bot não está ativa'))
        if (!this.ready && this.notReadyInTime) return Promise.reject(new Error(NOT_READY))
        if (this.queue.length >= this.maxQueue) return Promise.reject(new Error('fila do bot cheia'))
        return new Promise((resolve, reject) => {
            this.queue.push({ id: ++this.seq, text, origin, state: 'queued', promptId: null, resolve, reject, timer: null })
            this.dispatch()
        })
    }

    busy() {
        return !!this.awaiting || this.turns.some(t => t.state === 'running')
    }

    dispatch() {
        if (!this.alive || !this.ready || this.busy() || !this.queue.length) return this.recompute()
        const entry = this.queue.shift()
        entry.state = 'injecting'
        this.awaiting = entry
        entry.timer = this.timers.set(() => this.ackTimedOut(entry), this.ackTimeoutMs)
        this.recompute()
        this.emit('inject', entry)
    }

    ackTimedOut(entry) {
        if (this.awaiting !== entry) return
        this.awaiting = null
        entry.reject?.(new Error('o bot não confirmou a mensagem (há um diálogo aberto no terminal?)'))
        this.sticky = 'error'
        this.recompute()
        this.dispatch()
    }

    /** Provedores sem ids: o hub confirma depois de escrever o Enter. */
    confirmInjected(entry) {
        if (this.awaiting !== entry) return
        this.clear(entry)
        this.awaiting = null
        this.openTurn(entry)
    }

    // ---- sinais do CLI ----
    onPromptSubmit(promptId, prompt = '') {
        if (!this.alive) return
        const a = this.awaiting
        const head = a ? a.text.slice(0, 40) : ''
        if (a && prompt.includes(head)) {
            this.clear(a)
            this.awaiting = null
            a.promptId = promptId
            this.openTurn(a)
        } else {
            // turno digitado direto pelo usuário no terminal
            this.openTurn({ id: ++this.seq, text: prompt, origin: 'terminal', promptId, resolve: null, reject: null })
        }
    }

    /** Provedores sem UserPromptSubmit: o usuário apertou Enter no terminal com o bot livre. */
    onUserEnter() {
        if (!this.alive || !this.ready || this.busy() || this.useUps) return
        this.openTurn({ id: ++this.seq, text: '', origin: 'terminal', promptId: null, resolve: null, reject: null })
    }

    openTurn(entry) {
        entry.state = 'running'
        entry.openedAt = Date.now() // para medir a duração do turno (métricas)
        entry.timer = this.timers.set(() => this.turnTimedOut(entry), this.turnTimeoutMs)
        this.turns.push(entry)
        this.recompute()
    }

    turnTimedOut(entry) {
        if (entry.state !== 'running') return
        entry.state = 'timedout' // fica na lista só para descartar o Stop tardio
        entry.reject?.(new Error(`o bot demorou mais de ${Math.round(this.turnTimeoutMs / 1000)}s para responder`))
        entry.resolve = entry.reject = null
        this.sticky = 'waiting'
        this.emit('timeout', entry)
        this.recompute()
        this.dispatch()
    }

    /** Fim de turno vindo do hook. Retorna true se fechou um turno. */
    onStop(promptId, message) {
        const full = String(message ?? '')
        const idx = promptId == null
            ? this.turns.findIndex(t => t.state === 'running')
            : this.turns.findIndex(t => t.promptId === promptId)
        if (idx < 0) {
            this.emit('drop', { promptId, reason: 'turno desconhecido' })
            return false
        }
        const [turn] = this.turns.splice(idx, 1)
        this.clear(turn)
        if (turn.state === 'timedout') {
            this.emit('drop', { promptId, reason: 'resposta tardia de turno expirado' })
            this.recompute()
            this.dispatch()
            return false
        }
        this.sticky = null
        turn.resolve?.({ full, promptId: turn.promptId, origin: turn.origin })
        this.emit('reply', { origin: turn.origin, full, promptId: turn.promptId, entry: turn })
        this.recompute()
        this.dispatch()
        return true
    }

    // ---- estado ----
    recompute() {
        let next
        if (!this.alive) next = 'stopped'
        else if (this.busy()) next = 'working'
        else next = this.sticky || 'idle'
        this.setStatus(next)
    }

    setStatus(status) {
        if (status === this.status) return
        this.status = status
        this.emit('status', status)
    }

    clear(entry) {
        if (entry.timer) this.timers.clear(entry.timer)
        entry.timer = null
    }
}

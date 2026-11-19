import { config } from '../config.js'
import { getApiKey, hasApiKey } from '../connections.js'

export const provider = 'grok'
export const kind = 'repl'
export const useUps = true // o REPL avisa início/fim de turno com ids, como um CLI com hooks

const PROMPT = '\x1b[36mgrok>\x1b[0m '

/**
 * REPL do Grok (sem CLI): "terminal virtual" com a mesma interface mínima de um pty
 * (write/onData/onExit/resize/kill) + onTurnStart/onTurnEnd/onReady, ligados à fila de turnos.
 * Streaming da API da xAI (compatível com a da OpenAI). Ferramentas MCP para o Grok: pendente.
 */
export class GrokRepl {
    constructor(bot, launch = {}) {
        this.bot = bot
        this.pid = 0
        this.history = launch.systemPrompt ? [{ role: 'system', content: launch.systemPrompt }] : []
        this.line = ''
        this.paste = false
        this.seq = 0
        this.chain = Promise.resolve()
        this.abort = new AbortController()
        this.cb = { data: null, exit: null, start: null, end: null, ready: null }
        // Eventos só depois de quem criou registrar os callbacks.
        setTimeout(() => {
            this.emit(`\x1b[1mGrok\x1b[0m — REPL do Hub (${bot.name}, papel: ${bot.role}). Digite e pressione Enter.\r\n\r\n${PROMPT}`)
            this.cb.ready?.()
        }, 0)
    }

    onData(cb) { this.cb.data = cb }
    onExit(cb) { this.cb.exit = cb }
    onTurnStart(cb) { this.cb.start = cb }
    onTurnEnd(cb) { this.cb.end = cb }
    onReady(cb) { this.cb.ready = cb }
    resize() {}

    kill() {
        this.abort.abort()
        setTimeout(() => this.cb.exit?.({ exitCode: 0 }), 0)
    }

    emit(text) {
        this.cb.data?.(text)
    }

    /** Edição de linha simples: eco, backspace, Ctrl-C e colagem (bracketed paste) com várias linhas. */
    write(data) {
        for (let i = 0; i < data.length;) {
            if (data.startsWith('\x1b[200~', i)) { this.paste = true; i += 6; continue }
            if (data.startsWith('\x1b[201~', i)) { this.paste = false; i += 6; continue }
            const ch = data[i++]
            if (this.paste) { this.line += ch; this.emit(ch === '\n' ? '\r\n' : ch); continue }
            if (ch === '\r') { this.submit(); continue }
            if (ch === '\x7f' || ch === '\b') {
                if (this.line.length) { this.line = this.line.slice(0, -1); this.emit('\b \b') }
                continue
            }
            if (ch === '\x03') { this.line = ''; this.emit(`^C\r\n${PROMPT}`); continue }
            if (ch === '\x1b') { // outras sequências de escape (setas etc.): descarta
                const m = /^\x1b\[[0-9;?]*[ -/]*[@-~]/.exec(data.slice(i - 1))
                if (m) i += m[0].length - 1
                continue
            }
            if (ch >= ' ') { this.line += ch; this.emit(ch) }
        }
    }

    submit() {
        const text = this.line.trim()
        this.line = ''
        this.emit('\r\n')
        if (!text) return this.emit(PROMPT)
        this.chain = this.chain.then(() => this.turn(text))
    }

    async turn(text) {
        const promptId = `grok-${++this.seq}`
        this.cb.start?.({ promptId, prompt: text })
        let answer = ''
        try {
            const key = getApiKey('grok')
            if (!key) throw new Error('chave da API da xAI não configurada (PUT /connections/grok)')
            this.history.push({ role: 'user', content: text })
            this.emit('\x1b[33m●\x1b[0m ')
            answer = await this.stream(key, delta => this.emit(delta.replace(/\r?\n/g, '\r\n')))
            this.history.push({ role: 'assistant', content: answer })
        } catch (error) {
            if (this.history.at(-1)?.role === 'user') this.history.pop() // não deixa pergunta sem resposta no histórico
            answer = `[erro do Grok] ${error.message}`
            this.emit(`\x1b[31m${answer}\x1b[0m`)
        }
        this.emit(`\r\n\r\n${PROMPT}`)
        this.cb.end?.({ promptId, message: answer })
    }

    /** Streaming SSE de /chat/completions; chama onDelta a cada pedaço e devolve o texto completo. */
    async stream(key, onDelta) {
        const res = await fetch(`${config.xaiBaseUrl}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify({ model: this.bot.config?.model || config.xaiModel, messages: this.history, stream: true }),
            signal: this.abort.signal
        })
        if (!res.ok) {
            const body = (await res.text()).slice(0, 200)
            throw new Error(`HTTP ${res.status} ${body}`.trim())
        }
        const decoder = new TextDecoder()
        let buffer = ''
        let full = ''
        for await (const chunk of res.body) {
            buffer += decoder.decode(chunk, { stream: true })
            let nl
            while ((nl = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, nl).trim()
                buffer = buffer.slice(nl + 1)
                if (!line.startsWith('data:')) continue
                const payload = line.slice(5).trim()
                if (payload === '[DONE]') continue
                try {
                    const delta = JSON.parse(payload).choices?.[0]?.delta?.content
                    if (delta) { full += delta; onDelta(delta) }
                } catch { /* pedaço incompleto/ignorável */ }
            }
        }
        return full
    }
}

export function startPty(bot, _size, launch = {}) {
    return new GrokRepl(bot, launch)
}

export function healthCheck() {
    // Sem chamada de rede: o teste real da chave (F1) é uma ação explícita do usuário.
    const ok = hasApiKey('grok')
    return Promise.resolve({ ok, detail: ok ? 'chave de API configurada' : 'sem chave de API da xAI' })
}

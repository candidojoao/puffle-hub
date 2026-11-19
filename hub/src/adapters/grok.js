import { config } from '../config.js'
import { getApiKey, hasApiKey } from '../connections.js'

export const provider = 'grok'
export const kind = 'repl'
export const useUps = true // o REPL avisa início/fim de turno com ids, como um CLI com hooks

const PROMPT = '\x1b[36mgrok>\x1b[0m '

/**
 * REPL do Grok (sem CLI): "terminal virtual" com a mesma interface mínima de um pty
 * (write/onData/onExit/resize/kill) + onTurnStart/onTurnEnd/onReady, ligados à fila de turnos.
 * Streaming da API da xAI (compatível com a da OpenAI). Ferramentas do Hub (listar_bots, enviar_para_bot, ler_saida) por
 * function calling: `launch.tools = { definitions, call(name, args) }` (o mesmo handler do MCP dos outros provedores).
 */
export class GrokRepl {
    constructor(bot, launch = {}) {
        this.bot = bot
        this.tools = launch.tools || null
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
        let lastUsage = null
        const mark = this.history.length
        try {
            const key = getApiKey('grok')
            if (!key) throw new Error('chave da API da xAI não configurada (PUT /connections/grok)')
            this.history.push({ role: 'user', content: text })
            this.emit('\x1b[33m●\x1b[0m ')
            // Laço de ferramentas: o modelo pede uma ferramenta, o Hub executa, o resultado volta ao modelo (até 8 voltas).
            for (let round = 0; ; round++) {
                const { full, toolCalls, usage } = await this.stream(key, delta => this.emit(delta.replace(/\r?\n/g, '\r\n')))
                lastUsage = usage
                if (!toolCalls.length || !this.tools) { answer = full; break }
                if (round >= 8) throw new Error('muitas chamadas de ferramenta seguidas')
                this.history.push({
                    role: 'assistant', content: full || null,
                    tool_calls: toolCalls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } }))
                })
                for (const call of toolCalls) {
                    this.emit(`\r\n\x1b[2m⚙ ${call.name}\x1b[0m\r\n`)
                    let result
                    try {
                        result = await this.tools.call(call.name, JSON.parse(call.arguments || '{}'))
                    } catch (error) {
                        result = `Erro: ${error.message}`
                    }
                    this.history.push({ role: 'tool', tool_call_id: call.id, content: String(result).slice(0, 8000) })
                }
                this.emit('\x1b[33m●\x1b[0m ')
            }
            this.history.push({ role: 'assistant', content: answer })
        } catch (error) {
            this.history.length = mark // descarta tudo deste turno (pergunta, chamadas de ferramenta) em caso de erro
            answer = `[erro do Grok] ${error.message}`
            this.emit(`\x1b[31m${answer}\x1b[0m`)
        }
        this.emit(`\r\n\r\n${PROMPT}`)
        // Contexto: o prompt do último chamado (usage da API) ou, sem usage, uma estimativa pelo tamanho do histórico (~4 caracteres por token)
        const contextTokens = Number.isFinite(lastUsage?.prompt_tokens)
            ? lastUsage.prompt_tokens
            : Math.round(JSON.stringify(this.history).length / 4)
        this.cb.end?.({ promptId, message: answer, contextTokens, contextWindow: config.xaiContextWindow })
    }

    /** Streaming SSE de /chat/completions; chama onDelta a cada pedaço e devolve o texto completo. */
    async stream(key, onDelta) {
        const res = await fetch(`${config.xaiBaseUrl}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify({
                model: this.bot.config?.model || config.xaiModel,
                messages: this.history,
                stream: true,
                stream_options: { include_usage: true }, // a API devolve usage.prompt_tokens no último pedaço
                ...(this.tools?.definitions?.length ? {
                    tools: this.tools.definitions.map(d => ({ type: 'function', function: { name: d.name, description: d.description, parameters: d.inputSchema } }))
                } : {})
            }),
            signal: this.abort.signal
        })
        if (!res.ok) {
            const body = (await res.text()).slice(0, 200)
            throw new Error(`HTTP ${res.status} ${body}`.trim())
        }
        const decoder = new TextDecoder()
        let buffer = ''
        let full = ''
        let usage = null
        const calls = [] // tool_calls em pedaços: índice -> { id, name, arguments }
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
                    const chunk = JSON.parse(payload)
                    if (chunk.usage) usage = chunk.usage
                    const delta = chunk.choices?.[0]?.delta
                    if (delta?.content) { full += delta.content; onDelta(delta.content) }
                    for (const tc of delta?.tool_calls || []) {
                        const c = (calls[tc.index ?? 0] ||= { id: '', name: '', arguments: '' })
                        if (tc.id) c.id = tc.id
                        if (tc.function?.name) c.name += tc.function.name
                        if (tc.function?.arguments) c.arguments += tc.function.arguments
                    }
                } catch { /* pedaço incompleto/ignorável */ }
            }
        }
        return { full, usage, toolCalls: calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${i}` })) }
    }
}

export function startPty(bot, _size, launch = {}) {
    return new GrokRepl(bot, launch)
}

export function healthCheck() {
    // Sem chamada de rede: o teste real da chave (F1) é uma ação explícita do usuário.
    const key = getApiKey('grok')
    if (!key) return Promise.resolve({ ok: false, detail: 'sem chave de API da xAI' })

    // As chaves da xAI começam com "xai-" e são longas. Um valor curto/diferente costuma ser o ID da chave ou um trecho cortado.
    if (!key.startsWith('xai-') || key.length < 20) {
        return Promise.resolve({ ok: false, detail: 'a chave salva não parece uma chave da xAI (deve começar com xai- e ser longa): copie a chave inteira em console.x.ai' })
    }

    return Promise.resolve({ ok: true, detail: 'chave de API configurada' })
}

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { config } from './config.js'
import { secretMatches, originAllowed, TokenStore } from './auth.js'
import { BotRegistry } from './registry.js'
import { SessionManager } from './sessions.js'
import * as claude from './adapters/claude-code.js'
import { TaskManager } from './tasks.js'
import { Orchestrator } from './orchestrator.js'
import { createMcpHandler } from './mcp.js'
import { setApiKey, clearApiKey } from './connections.js'
import { ProviderChecker } from './providers.js'
import { LoginManager } from './logins.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const MAX_BODY = 2 * 1024 * 1024

const STATIC = {
    '/': ['public/test.html', 'text/html; charset=utf-8'],
    '/vendor/xterm.js': ['node_modules/@xterm/xterm/lib/xterm.js', 'text/javascript'],
    '/vendor/xterm.css': ['node_modules/@xterm/xterm/css/xterm.css', 'text/css'],
    '/vendor/addon-fit.js': ['node_modules/@xterm/addon-fit/lib/addon-fit.js', 'text/javascript']
}

function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
}

async function readJson(req) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
        size += chunk.length
        if (size > MAX_BODY) throw Object.assign(new Error('corpo grande demais'), { status: 413 })
        chunks.push(chunk)
    }
    if (!size) return {}
    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
        throw Object.assign(new Error('JSON inválido'), { status: 400 })
    }
}

export function createHub() {
    const registry = new BotRegistry()
    const sessions = new SessionManager(registry)
    const tasks = new TaskManager({ maxHops: config.maxHops, maxMessages: config.maxMessages, timeoutMs: config.taskTimeoutMs })
    const orchestrator = new Orchestrator({ registry, sessions, tasks })
    const checker = new ProviderChecker(sessions.adapters)
    const logins = new LoginManager(sessions.adapters, checker)
    const mcp = createMcpHandler({ registry, sessions, orchestrator })
    // Grok não tem MCP: recebe as mesmas ferramentas do Hub por function calling (o handler é o do /mcp).
    const baseLaunch = sessions.launchOptions
    sessions.launchOptions = bot => ({
        ...baseLaunch(bot),
        tools: {
            definitions: mcp.TOOLS,
            async call(name, args) {
                const r = await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, bot)
                const text = (r?.result?.content || []).map(c => c.text).join('\n') || r?.error?.message || ''
                if (r?.result?.isError || r?.error) throw new Error(text || 'falha na ferramenta')
                return text
            }
        }
    })
    const tokens = new TokenStore(config.tokenTtlMs)
    const server = createServer()
    const wss = new WebSocketServer({ noServer: true })
    const eventClients = new Set()

    const allowedOrigins = () => [
        ...config.allowedOrigins,
        `http://127.0.0.1:${config.port}`,
        `http://localhost:${config.port}`
    ]

    function broadcast(message) {
        const data = JSON.stringify(message)
        for (const ws of eventClients) if (ws.readyState === 1) ws.send(data)
    }
    sessions.on('status', ({ petId, status }) => broadcast({ type: 'status', petId, status }))
    sessions.on('reply', ({ petId, short, full }) => broadcast({ type: 'reply', petId, short, full }))
    logins.on('connection', c => broadcast({ type: 'connection', ...c }))
    orchestrator.on('talk', talk => broadcast({ type: 'talk', ...talk }))
    orchestrator.on('task_limit', info => broadcast({ type: 'task_limit', ...info }))

    server.on('request', async (req, res) => {
        try {
            const url = new URL(req.url, 'http://hub.local')
            const path = url.pathname

            if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true })

            if (req.method === 'GET' && STATIC[path]) {
                const [file, type] = STATIC[path]
                const body = await readFile(root + file)
                res.writeHead(200, { 'Content-Type': type })
                return res.end(body)
            }

            // MCP: autenticado por token PRÓPRIO de cada bot (não pelo segredo do servidor).
            if (path === '/mcp') {
                if (req.method !== 'POST') return send(res, 405, { error: 'use POST' })
                const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
                const caller = registry.byMcpToken(bearer)
                if (!caller) return send(res, 401, { error: 'não autorizado' })
                const body = await readJson(req)
                const batch = Array.isArray(body)
                const replies = []
                for (const message of batch ? body : [body]) {
                    const r = await mcp.handle(message, caller)
                    if (r) replies.push(r)
                }
                if (!replies.length) { res.writeHead(202); return res.end() }
                return send(res, 200, batch ? replies : replies[0])
            }

            // Hooks dos CLIs: autenticados pelo token de hook do PRÓPRIO bot (D1), nunca pelo HUB_SECRET.
            if (path.startsWith('/hooks/')) {
                if (req.method !== 'POST') return send(res, 405, { error: 'use POST' })
                const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
                const bot = registry.byHookToken(bearer)
                if (!bot || String(bot.petId) !== path.split('/')[2]) return send(res, 401, { error: 'não autorizado' })
                sessions.hook(bot.petId, await readJson(req))
                return send(res, 200, { ok: true })
            }

            if (!secretMatches(req.headers['x-hub-secret'], config.secret)) {
                return send(res, 401, { error: 'não autorizado' })
            }

            const parts = path.split('/').filter(Boolean)
            const [resource, id, action] = parts

            if (req.method === 'GET' && resource === 'providers' && !id) {
                return send(res, 200, { providers: await checker.list() })
            }

            // F1: teste de conexão (profundo: pode gastar uma chamada de modelo) e login pelo CLI do provedor.
            if (resource === 'connections' && config.providers.includes(id) && req.method === 'POST' && action === 'test') {
                return send(res, 200, await checker.check(id, { deep: true }))
            }
            if (resource === 'connections' && config.providers.includes(id) && req.method === 'POST' && action === 'login') {
                const { cols, rows } = await readJson(req)
                logins.start(id, { cols: Number(cols) || undefined, rows: Number(rows) || undefined })
                return send(res, 200, { token: tokens.issue(`login:${id}`), ttlMs: config.tokenTtlMs })
            }

            // Chave de API do Grok (sem CLI): só no Hub, nunca devolvida.
            if (resource === 'connections' && id === 'grok' && !action) {
                if (req.method === 'PUT') {
                    const { apiKey } = await readJson(req)
                    if (typeof apiKey !== 'string' || !/^\S{8,500}$/.test(apiKey)) return send(res, 400, { error: 'chave inválida' })
                    setApiKey('grok', apiKey)
                    return send(res, 200, { ok: true, configured: true })
                }
                if (req.method === 'DELETE') { clearApiKey('grok'); return send(res, 200, { ok: true, configured: false }) }
            }

            if (resource === 'bots') {
                if (!id && req.method === 'GET') return send(res, 200, { bots: registry.list() })
                if (!id && req.method === 'POST') {
                    const result = registry.register(await readJson(req))
                    return result.error ? send(res, 400, { error: result.error }) : send(res, 201, { bot: result.bot })
                }
                const bot = registry.get(id)
                if (!bot) return send(res, 404, { error: 'bot não encontrado' })

                if (!action && req.method === 'GET') return send(res, 200, { bot })
                if (!action && req.method === 'PATCH') {
                    const result = registry.update(id, await readJson(req))
                    return result.error ? send(res, 400, { error: result.error }) : send(res, 200, { bot: result.bot })
                }
                if (!action && req.method === 'DELETE') {
                    sessions.stop(id)
                    registry.remove(id)
                    return send(res, 200, { ok: true })
                }
                if (req.method === 'GET' && action === 'metrics') return send(res, 200, sessions.metrics(id))
                if (req.method === 'POST' && action === 'start') { sessions.start(id); return send(res, 200, { bot }) }
                if (req.method === 'POST' && action === 'stop') { sessions.stop(id); return send(res, 200, { bot }) }
                // Reiniciar = recomeçar do zero (esquece a conversa); Parar/ociosidade preservam e retomam.
                if (req.method === 'POST' && action === 'restart') { bot.sessionId = null; sessions.restart(id); return send(res, 200, { bot }) }
                if (req.method === 'POST' && action === 'messages') {
                    const { text } = await readJson(req)
                    const reply = await orchestrator.startTask(id, text)
                    return send(res, 200, reply)
                }
            }

            if (req.method === 'POST' && resource === 'sessions' && id && action === 'token') {
                if (id !== '*' && !registry.get(id)) return send(res, 404, { error: 'bot não encontrado' })
                return send(res, 200, { token: tokens.issue(id), ttlMs: config.tokenTtlMs })
            }

            return send(res, 404, { error: 'rota não encontrada' })
        } catch (error) {
            const status = error.status || 500
            if (status === 500) console.error('[hub] erro:', error.message)
            send(res, status, { error: error.message })
        }
    })

    server.on('upgrade', (req, socket, head) => {
        const reject = (code, text) => {
            socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`)
            socket.destroy()
        }
        try {
            const url = new URL(req.url, 'http://hub.local')
            const [kind, petId] = url.pathname.split('/').filter(Boolean)
            if (!originAllowed(req.headers.origin, allowedOrigins())) return reject(403, 'Forbidden')

            const scope = kind === 'events' ? '*' : kind === 'login' ? `login:${petId}` : petId
            if (kind !== 'events' && kind !== 'term' && kind !== 'login') return reject(404, 'Not Found')
            if (!tokens.consume(url.searchParams.get('token'), scope)) return reject(401, 'Unauthorized')
            if (kind === 'term' && !registry.get(petId)) return reject(404, 'Not Found')
            if (kind === 'login' && !config.providers.includes(petId)) return reject(404, 'Not Found')

            wss.handleUpgrade(req, socket, head, ws => {
                if (kind === 'events') return attachEvents(ws)
                if (kind === 'login') return attachLogin(ws, petId)
                attachTerminal(ws, petId, url)
            })
        } catch {
            reject(400, 'Bad Request')
        }
    })

    function attachEvents(ws) {
        eventClients.add(ws)
        ws.on('close', () => eventClients.delete(ws))
        ws.on('error', () => eventClients.delete(ws))
    }

    /** Terminal do login do provedor (F1): o mesmo protocolo do terminal dos bots. */
    function attachLogin(ws, provider) {
        if (!logins.has(provider)) {
            ws.send(JSON.stringify({ type: 'error', message: 'nenhum login em andamento' }))
            return ws.close()
        }
        ws.send(JSON.stringify({ type: 'output', data: logins.scrollback(provider) }))
        const onOutput = e => {
            if (e.provider === provider && ws.readyState === 1) ws.send(JSON.stringify({ type: 'output', data: e.chunk }))
        }
        logins.on('output', onOutput)
        ws.on('message', raw => {
            let msg
            try { msg = JSON.parse(raw.toString()) } catch { return }
            if (msg.type === 'input' && typeof msg.data === 'string') logins.write(provider, msg.data)
            else if (msg.type === 'resize') logins.resize(provider, Number(msg.cols), Number(msg.rows))
        })
        const cleanup = () => logins.off('output', onOutput)
        ws.on('close', cleanup)
        ws.on('error', cleanup)
    }

    function attachTerminal(ws, petId, url) {
        const size = { cols: Number(url.searchParams.get('cols')) || 100, rows: Number(url.searchParams.get('rows')) || 30 }
        try {
            sessions.start(petId, size)
        } catch (error) {
            ws.send(JSON.stringify({ type: 'error', message: error.message }))
            return ws.close()
        }
        ws.send(JSON.stringify({ type: 'output', data: sessions.scrollback(petId) }))
        sessions.viewerAttached(petId)

        const onOutput = e => {
            if (e.petId === Number(petId) && ws.readyState === 1) ws.send(JSON.stringify({ type: 'output', data: e.chunk }))
        }
        sessions.on('output', onOutput)
        ws.on('message', raw => {
            let msg
            try { msg = JSON.parse(raw.toString()) } catch { return }
            if (msg.type === 'input' && typeof msg.data === 'string') sessions.write(petId, msg.data)
            else if (msg.type === 'resize') sessions.resize(petId, Number(msg.cols), Number(msg.rows))
        })
        let detached = false
        const cleanup = () => {
            sessions.off('output', onOutput)
            if (!detached) { detached = true; sessions.viewerDetached(petId) }
        }
        ws.on('close', cleanup)
        ws.on('error', cleanup)
    }

    return {
        server,
        registry,
        sessions,
        checker,
        logins,
        orchestrator,
        tasks,
        tokens,
        listen: () => new Promise(resolve => server.listen(config.port, config.host, resolve)),
        close: () => new Promise(resolve => {
            sessions.stopAll()
            logins.stopAll()
            for (const ws of wss.clients) ws.terminate()
            server.close(() => resolve())
        })
    }
}

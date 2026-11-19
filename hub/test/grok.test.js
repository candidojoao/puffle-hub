import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
const KEY = 'xai-chave-de-teste-123456'
let hub, xai, xaiRequests
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }
const strip = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g, '')
const say = (petId, text) => fetch(`${base()}/bots/${petId}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text }) })

/** xAI falsa: valida o Bearer e responde em streaming SSE, uma palavra por pedaço. */
function startFakeXai() {
    xaiRequests = []
    return new Promise(resolve => {
        const server = createServer((req, res) => {
            let body = ''
            req.on('data', d => { body += d })
            req.on('end', async () => {
                const parsed = JSON.parse(body || '{}')
                xaiRequests.push({ url: req.url, auth: req.headers.authorization, body: parsed })
                if (req.headers.authorization !== `Bearer ${KEY}`) { res.writeHead(401); return res.end('{"error":"chave"}') }
                const lastMsg = parsed.messages.at(-1)
                const last = lastMsg.content ?? ''
                if (lastMsg.role === 'tool') {
                    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
                    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `Ferramenta devolveu: ${last.slice(0, 160)}` } }] })}\n\n`)
                    res.write('data: [DONE]\n\n')
                    return res.end()
                }
                if (last.includes('USAR_FERRAMENTA')) {
                    xaiRequests.at(-1).hadTools = Array.isArray(parsed.tools) && parsed.tools.map(t => t.function.name)
                    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
                    // tool_call em pedaços, como a API faz: id+nome primeiro, argumentos depois
                    res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'listar_', arguments: '' } }] } }] })}\n\n`)
                    res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'bots', arguments: '{}' } }] } }] })}\n\n`)
                    res.write('data: [DONE]\n\n')
                    return res.end()
                }
                const words = (last.includes('FALHA') ? [] : `Resposta do Grok para: ${last}`.split(' '))
                if (!words.length) { res.writeHead(500); return res.end('boom') }
                res.writeHead(200, { 'Content-Type': 'text/event-stream' })
                for (const [i, w] of words.entries()) {
                    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: (i ? ' ' : '') + w } }] })}\n\n`)
                    await new Promise(r => setTimeout(r, 15))
                }
                res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1234, completion_tokens: 7 } })}\n\n`)
                res.write('data: [DONE]\n\n')
                res.end()
            })
        }).listen(0, '127.0.0.1', () => resolve(server))
    })
}

before(async () => {
    process.env.HUB_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'hubcfg-')) // não toca na config real do usuário
    process.env.HUB_SECRET = SECRET
    xai = await startFakeXai()
    config.secret = SECRET
    config.port = 22070 + Math.floor(Math.random() * 500)
    config.xaiBaseUrl = `http://127.0.0.1:${xai.address().port}/v1`
    config.headlessFallback = false
    hub = createHub()
    await hub.listen()
    const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 61, name: 'Grokito', provider: 'grok', role: 'analista', workdir: '/tmp' }) })
    assert.equal(r.status, 201)
})
after(async () => {
    delete process.env.HUB_SECRET
    delete process.env.HUB_CONFIG_DIR
    await hub.close()
    xai.close()
})

test('Grok: sem chave configurada a mensagem recebe um erro claro (não trava)', async () => {
    const r = await (await say(61, 'oi')).json()
    assert.match(r.full, /\[erro do Grok\] chave da API da xAI não configurada/)
    assert.equal(hub.registry.get(61).status, 'idle')
    assert.equal(xaiRequests.length, 0)
})

test('Grok: a chave fica só no Hub (arquivo 0600), nunca é devolvida nem vai ao ambiente do bot', async () => {
    const bad = await fetch(`${base()}/connections/grok`, { method: 'PUT', headers: auth, body: JSON.stringify({ apiKey: 'curta' }) })
    assert.equal(bad.status, 400)
    const ok = await fetch(`${base()}/connections/grok`, { method: 'PUT', headers: auth, body: JSON.stringify({ apiKey: KEY }) })
    assert.deepEqual(await ok.json(), { ok: true, configured: true })
    const file = join(process.env.HUB_CONFIG_DIR, 'connections.json')
    assert.equal(statSync(file).mode & 0o777, 0o600)
    const providers = await (await fetch(`${base()}/providers`, { headers: auth })).text()
    assert.ok(!providers.includes(KEY))
    assert.match(providers, /"provider":"grok","implemented":true,"ok":true/)
    assert.ok(readFileSync(file, 'utf8').includes(KEY))
    assert.equal((await fetch(`${base()}/connections/grok`, { method: 'PUT', body: '{}' })).status, 401) // exige o segredo do Hub
})

test('Grok: [chat] vai ao REPL, a resposta chega em streaming, aparece no terminal e fecha o turno', async () => {
    const r = await (await say(61, 'qual é a capital da França? ação')).json()
    assert.equal(r.full, 'Resposta do Grok para: [chat] qual é a capital da França? ação')
    const s = strip(hub.sessions.scrollback(61))
    assert.match(s, /grok> /)
    assert.match(s, /\[chat\] qual é a capital da França\? ação/) // eco da mensagem injetada
    assert.match(s, /● Resposta do Grok para: \[chat\] qual/) // resposta em streaming no terminal
    const req = xaiRequests.at(-1)
    assert.equal(req.url, '/v1/chat/completions')
    assert.equal(req.body.stream, true)
    assert.equal(req.auth, `Bearer ${KEY}`)
    assert.equal(req.body.messages[0].role, 'system') // identidade do bot
    assert.ok(!s.includes(KEY)) // a chave nunca aparece no terminal
})

test('Grok: o histórico acumula entre mensagens e a fila mantém a ordem', async () => {
    const replies = await Promise.all(['um', 'dois'].map(t => say(61, t).then(r => r.json())))
    assert.deepEqual(replies.map(r => r.full), ['Resposta do Grok para: [chat] um', 'Resposta do Grok para: [chat] dois'])
    const roles = xaiRequests.at(-1).body.messages.map(m => m.role)
    // histórico enviado: sistema + troca anterior + "um" respondido + "dois" (a pergunta sem chave foi descartada)
    assert.deepEqual(roles, ['system', 'user', 'assistant', 'user', 'assistant', 'user'])
})

test('Grok: erro HTTP da API vira resposta de erro e o REPL continua utilizável', async () => {
    const r = await (await say(61, 'FALHA aqui')).json()
    assert.match(r.full, /\[erro do Grok\] HTTP 500/)
    const ok = await (await say(61, 'de novo')).json()
    assert.equal(ok.full, 'Resposta do Grok para: [chat] de novo') // a pergunta que falhou não ficou no histórico
})

test('Grok: o usuário digita no terminal (aba </>) e o turno vira reply com origem terminal', async () => {
    const replies = []
    hub.sessions.on('reply', r => r.petId === 61 && replies.push(r))
    const t = (await (await fetch(`${base()}/sessions/61/token`, { method: 'POST', headers: auth })).json()).token
    const ws = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/term/61?token=${t}`, { origin: `http://127.0.0.1:${config.port}` })
        w.on('open', () => resolve(w))
    })
    for (const ch of 'olá!') ws.send(JSON.stringify({ type: 'input', data: ch }))
    ws.send(JSON.stringify({ type: 'input', data: '\x7f' })) // backspace remove o "!"
    ws.send(JSON.stringify({ type: 'input', data: '\r' }))
    await new Promise(r => setTimeout(r, 40))
    assert.equal(hub.registry.get(61).status, 'working')
    await new Promise(r => setTimeout(r, 500))
    ws.close()
    assert.equal(hub.registry.get(61).status, 'idle')
    assert.deepEqual(replies.map(r => [r.origin, r.full]), [['terminal', 'Resposta do Grok para: olá']])
})

test('Grok: function calling — o modelo pede listar_bots, o Hub executa e o resultado volta ao modelo', async () => {
    const r = await (await say(61, 'USAR_FERRAMENTA agora')).json()
    // resposta final usa o resultado da ferramenta (que lista os bots do Hub, inclusive o próprio Grokito)
    assert.match(r.full, /Ferramenta devolveu: .*Grokito/s)
    const first = xaiRequests.find(q => q.hadTools)
    assert.ok(first.hadTools.includes('listar_bots') && first.hadTools.includes('enviar_para_bot'))
    const roles = xaiRequests.at(-1).body.messages.map(m => m.role)
    assert.ok(roles.includes('tool'), 'o resultado da ferramenta foi enviado de volta como role=tool')
    const s2 = strip(hub.sessions.scrollback(61))
    assert.match(s2, /⚙ listar_bots/) // o uso da ferramenta aparece no terminal
})

test('Grok: o contexto vem do usage.prompt_tokens da API (stream_options.include_usage) e a janela é configurável', async () => {
    config.xaiContextWindow = 10_000
    await (await say(61, 'qualquer coisa')).json()
    assert.equal(xaiRequests.at(-1).body.stream_options.include_usage, true)
    const m = await (await fetch(`${base()}/bots/61/metrics`, { headers: auth })).json()
    assert.equal(m.contextTokens, 1234)
    assert.equal(m.contextWindow, 10_000)
    assert.equal(m.contextPct, 12)
    config.xaiContextWindow = 256_000
})

test('Grok: o status avisa quando a chave salva não tem o formato da xAI (xai-… e longa)', async () => {
    const put = body => fetch(`${base()}/connections/grok`, { method: 'PUT', headers: auth, body: JSON.stringify(body) })
    const test = async () => (await fetch(`${base()}/connections/grok/test`, { method: 'POST', headers: auth, body: '{}' })).json()

    await put({ apiKey: 'm5cnABCDEFGH' }) // 12 caracteres, sem xai-
    const bad = await test()
    assert.equal(bad.ok, false, JSON.stringify(bad))
    assert.match(bad.detail, /não parece uma chave da xAI/)

    await put({ apiKey: KEY })
    const good = await test()
    assert.equal(good.ok, true, JSON.stringify(good))
})

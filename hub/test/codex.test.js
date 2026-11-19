import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
const FAKE = fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }
const strip = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g, '')
const say = (petId, text) => fetch(`${base()}/bots/${petId}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text }) })

before(async () => {
    chmodSync(FAKE, 0o755)
    process.env.HUB_SECRET = SECRET
    config.secret = SECRET
    config.port = 21070 + Math.floor(Math.random() * 500)
    config.codexBin = FAKE
    config.codexReadyDelayMs = 250
    config.injectEnterDelayMs = 40
    config.headlessFallback = false
    hub = createHub()
    await hub.listen()
    for (const [petId, name] of [[51, 'Codi'], [52, 'Codex2']]) {
        const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'codex', role: 'dev', workdir: '/tmp' }) })
        assert.equal(r.status, 201)
    }
})
after(async () => {
    delete process.env.HUB_SECRET
    await hub.close()
})

test('Codex: notify configurado no spawn, MCP por bearer_token_env_var e ambiente sem segredo do Hub', async () => {
    const r = await (await say(51, 'olá codex, ação')).json()
    assert.equal(r.full, 'codex eco: [chat] olá codex, ação') // resposta veio do notify (último argumento JSON)
    const s = strip(hub.sessions.scrollback(51))
    assert.match(s, /notify=\["[^"]+node","[^"]+codex-notify\.mjs"\]/) // caminho absoluto do node, array TOML válido
    assert.match(s, new RegExp(`mcp="http://127.0.0.1:${config.port}/mcp"`))
    assert.match(s, /HUB_SECRET=ausente/)
    assert.match(s, /HUB_MCP_TOKEN=presente/)
    assert.match(s, /> \[chat\] olá codex, ação/) // a mensagem aparece no terminal do Codex
    assert.equal(hub.registry.get(51).status, 'idle')
})

test('Codex: fila FIFO sem ids (fecha o turno mais antigo) e a sessão só injeta depois do atraso de prontidão', async () => {
    const replies = await Promise.all([1, 2, 3].map(i => say(52, `m${i}`).then(r => r.json())))
    assert.deepEqual(replies.map(r => r.full), ['codex eco: [chat] m1', 'codex eco: [chat] m2', 'codex eco: [chat] m3'])
})

test('Codex: o usuário digita no terminal -> working até o notify; reply com origem terminal', async () => {
    const replies = []
    hub.sessions.on('reply', r => r.petId === 51 && replies.push(r))
    const t = (await (await fetch(`${base()}/sessions/51/token`, { method: 'POST', headers: auth })).json()).token
    const ws = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/term/51?token=${t}`, { origin: `http://127.0.0.1:${config.port}` })
        w.on('open', () => resolve(w))
    })
    ws.send(JSON.stringify({ type: 'input', data: 'rode os testes\r' }))
    await new Promise(r => setTimeout(r, 40))
    assert.equal(hub.registry.get(51).status, 'working')
    await new Promise(r => setTimeout(r, 400))
    ws.close()
    assert.equal(hub.registry.get(51).status, 'idle')
    assert.deepEqual(replies.map(r => [r.origin, r.full]), [['terminal', 'codex eco: rode os testes']])
})

test('/providers lista os três provedores como implementados', async () => {
    const r = await (await fetch(`${base()}/providers`, { headers: auth })).json()
    const impl = Object.fromEntries(r.providers.map(p => [p.provider, p.implemented]))
    assert.deepEqual(impl, { 'claude-code': true, codex: true, grok: true })
})

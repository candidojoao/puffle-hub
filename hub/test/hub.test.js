import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from '../src/config.js'
import { TokenStore, secretMatches } from '../src/auth.js'
import { shorten } from '../src/adapters/claude-code.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }

before(async () => {
    config.secret = SECRET
    config.port = 17070 + Math.floor(Math.random() * 500)
    // pty de teste: um shell no lugar do CLI (o wrapper ignora as flags que o Hub passa ao claude)
    const wrapper = join(mkdtempSync(join(tmpdir(), 'fakecli-')), 'claude')
    writeFileSync(wrapper, '#!/bin/sh\nexec /bin/sh\n', { mode: 0o755 })
    config.claudeBin = wrapper
    hub = createHub()
    await hub.listen()
})
after(() => hub.close())

test('secretMatches compara em tempo constante e rejeita vazio', () => {
    assert.equal(secretMatches('abc', 'abc'), true)
    assert.equal(secretMatches('abd', 'abc'), false)
    assert.equal(secretMatches(undefined, 'abc'), false)
    assert.equal(secretMatches('abc', ''), false)
})

test('token é de uso único, expira e respeita o escopo', () => {
    let now = 1000
    const store = new TokenStore(60_000, () => now)
    const t = store.issue(5)
    assert.equal(store.consume(t, 6), false)
    const t2 = store.issue(5)
    assert.equal(store.consume(t2, 5), true)
    assert.equal(store.consume(t2, 5), false)
    const t3 = store.issue(5)
    now += 61_000
    assert.equal(store.consume(t3, 5), false)
})

test('shorten usa a primeira frase e corta em limite de palavra', () => {
    assert.equal(shorten('Olá, mundo. Segunda frase.'), 'Olá, mundo.')
    const long = shorten('palavra '.repeat(40))
    assert.ok(long.length <= 125 && long.endsWith('…'))
})

test('/health é público e não expõe detalhes', async () => {
    const r = await fetch(`${base()}/health`)
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { ok: true })
})

test('rotas da API exigem X-Hub-Secret', async () => {
    assert.equal((await fetch(`${base()}/bots`)).status, 401)
    assert.equal((await fetch(`${base()}/bots`, { headers: { 'X-Hub-Secret': 'errado' } })).status, 401)
})

test('registra bots e valida entrada', async () => {
    const bad = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 1, provider: 'x', role: 'r' }) })
    assert.equal(bad.status, 400)
    const ok = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 1, provider: 'claude-code', role: 'revisor', workdir: '/tmp' }) })
    assert.equal(ok.status, 201)
    assert.equal((await ok.json()).bot.status, 'stopped')
})

test('provedor sem adapter retorna 501 ao iniciar', async () => {
    // Todos os provedores agora têm adapter; simula um provedor ainda sem adapter removendo o do grok.
    delete hub.sessions.adapters.grok
    await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 9, provider: 'grok', role: 'r' }) })
    const r = await fetch(`${base()}/bots/9/start`, { method: 'POST', headers: auth })
    assert.equal(r.status, 501)
})

function open(path, origin) {
    return new Promise(resolve => {
        const ws = new WebSocket(`ws://127.0.0.1:${config.port}${path}`, { origin })
        ws.on('open', () => resolve({ ws }))
        ws.on('unexpected-response', (_req, res) => resolve({ status: res.statusCode }))
        ws.on('error', () => {})
    })
}

async function token(petId) {
    return (await (await fetch(`${base()}/sessions/${petId}/token`, { method: 'POST', headers: auth })).json()).token
}

test('WS recusa Origin não autorizado e token inválido', async () => {
    const t = await token(1)
    assert.equal((await open(`/term/1?token=${t}`, 'http://evil.example')).status, 403)
    assert.equal((await open('/term/1?token=nope', `http://127.0.0.1:${config.port}`)).status, 401)
})

test('WS terminal: token uso único, pty responde e eco funciona', async () => {
    const origin = `http://127.0.0.1:${config.port}`
    const t = await token(1)
    const { ws } = await open(`/term/1?token=${t}`, origin)
    assert.ok(ws, 'deveria conectar')
    assert.equal((await open(`/term/1?token=${t}`, origin)).status, 401) // reuso

    const out = await new Promise(resolve => {
        let buf = ''
        ws.on('message', raw => {
            const m = JSON.parse(raw.toString())
            if (m.type === 'output') buf += m.data
            if (buf.includes('olá-hub')) resolve(buf)
        })
        ws.send(JSON.stringify({ type: 'input', data: 'echo olá-hub\n' }))
    })
    assert.ok(out.includes('olá-hub'))
    ws.close()
})

test('dois bots têm ptys independentes', async () => {
    await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 2, provider: 'claude-code', role: 'b', workdir: '/tmp' }) })
    hub.sessions.start(1)
    hub.sessions.start(2)
    assert.notEqual(hub.sessions.sessions.get(1).pty.pid, hub.sessions.sessions.get(2).pty.pid)
    hub.sessions.stop(2)
    await new Promise(r => setTimeout(r, 300))
    assert.equal(hub.sessions.has(2), false)
    assert.equal(hub.sessions.has(1), true)
})

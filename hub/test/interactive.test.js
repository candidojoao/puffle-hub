import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
const FAKE = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }
const strip = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g, '')

async function register(petId, name) {
    const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'claude-code', role: `papel do ${name}`, workdir: '/tmp' }) })
    assert.equal(r.status, 201)
}
const say = (petId, text) => fetch(`${base()}/bots/${petId}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text }) })
const screen = petId => strip(hub.sessions.scrollback(petId))

before(async () => {
    chmodSync(FAKE, 0o755)
    process.env.HUB_SECRET = SECRET // simula o .env do Hub: NÃO pode vazar para o pty do bot
    config.secret = SECRET
    config.port = 20070 + Math.floor(Math.random() * 500)
    config.claudeBin = FAKE
    config.injectEnterDelayMs = 40
    config.headlessFallback = false
    hub = createHub()
    await hub.listen()
    await register(41, 'Maestro')
    await register(42, 'Revisor')
    await register(43, 'Solto')
})
after(async () => {
    delete process.env.HUB_SECRET
    await hub.close()
})

test('D1: @chat é injetado no pty como "[chat] …", respondido pelo hook, e aparece no terminal', async () => {
    const r = await say(41, 'olá, tudo bem? ação')
    assert.equal(r.status, 200)
    const body = await r.json()
    assert.equal(body.full, 'eco: [chat] olá, tudo bem? ação') // = last_assistant_message do hook Stop
    const s = screen(41)
    assert.match(s, /\[paste\] \[chat\] olá, tudo bem\? ação/) // chegou por bracketed paste, UTF-8 intacto
    assert.match(s, /● eco: \[chat\] olá/) // a resposta aparece no terminal
    assert.match(s, /HUB_SECRET=ausente/) // o segredo do Hub não existe no ambiente do bot
    assert.match(s, /--settings .*--strict-mcp-config --mcp-config .*--allowedTools mcp__puffle-hub__listar_bots/)
    assert.equal(hub.registry.get(41).status, 'idle')
})

test('D1: mensagens simultâneas esperam e são injetadas em ordem (FIFO)', async () => {
    const replies = await Promise.all([1, 2, 3].map(i => say(41, `mensagem ${i}`).then(r => r.json())))
    assert.deepEqual(replies.map(r => r.full), ['eco: [chat] mensagem 1', 'eco: [chat] mensagem 2', 'eco: [chat] mensagem 3'])
    const s = screen(41)
    assert.ok(s.indexOf('mensagem 1') < s.indexOf('mensagem 2') && s.indexOf('mensagem 2') < s.indexOf('mensagem 3'))
})

test('D1: texto de várias linhas chega intacto (bracketed paste)', async () => {
    const r = await (await say(41, 'linha um\nlinha dois: ação')).json()
    assert.equal(r.full, 'eco: [chat] linha um\nlinha dois: ação')
})

test('D1: o usuário digita direto no terminal -> working até o Stop, evento reply com origem terminal; chat espera', async () => {
    process.env.FAKE_WORK_MS = '600'
    await register(44, 'Digitador')
    await say(44, 'aquecer') // abre a sessão e a deixa pronta
    const replies = []
    hub.sessions.on('reply', r => r.petId === 44 && replies.push(r))
    const statuses = []
    hub.sessions.on('status', s => s.petId === 44 && statuses.push(s.status))

    const t = (await (await fetch(`${base()}/sessions/44/token`, { method: 'POST', headers: auth })).json()).token
    const ws = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/term/44?token=${t}`, { origin: `http://127.0.0.1:${config.port}` })
        w.on('open', () => resolve(w))
    })
    ws.send(JSON.stringify({ type: 'input', data: 'faça um teste\r' }))
    await new Promise(r => setTimeout(r, 250))
    assert.equal(hub.registry.get(44).status, 'working') // turno digitado no terminal
    const waiting = say(44, 'durante o turno do usuário') // espera na fila
    const result = await (await waiting).json()
    assert.equal(result.full, 'eco: [chat] durante o turno do usuário')
    ws.close()
    delete process.env.FAKE_WORK_MS

    assert.deepEqual(replies.map(r => r.origin), ['terminal', 'chat'])
    assert.equal(replies[0].full, 'eco: faça um teste')
    const s = screen(44)
    assert.ok(s.indexOf('[digitado] faça um teste') < s.indexOf('[paste] [chat] durante o turno'))
    assert.equal(statuses.at(-1), 'idle')
})

test('D1: CLI que não fica pronto (onboarding pendente) -> erro claro, sem travar para sempre', async () => {
    process.env.FAKE_NO_READY = '1'
    hub.sessions.queueOptions = { readyTimeoutMs: 400 }
    await register(45, 'Preso')
    const r = await say(45, 'oi')
    delete process.env.FAKE_NO_READY
    hub.sessions.queueOptions = {}
    assert.equal(r.status, 503)
    assert.match((await r.json()).error, /não ficou pronto/)
    assert.equal(hub.registry.get(45).status, 'error')
})

test('D1+MCP: Maestro -> Revisor pela fila; a ferramenta retorna a resposta capturada pelo hook; ambos aparecem no terminal', async () => {
    const talks = []
    hub.orchestrator.on('talk', t => talks.push(t.tipo))
    const r = await (await say(41, '@@delegar:Revisor:revise a função ação')).json()
    assert.equal(r.full, 'Revisor respondeu: eco: [Maestro → você] revise a função ação')
    assert.match(screen(42), /\[paste\] \[Maestro → você\] revise a função ação/) // pergunta no terminal do Revisor
    assert.match(screen(42), /● eco: \[Maestro → você\] revise/) // resposta dele no terminal
    assert.match(screen(41), /● ferramenta MCP retornou: eco: \[Maestro → você\]/) // resultado no terminal do Maestro
    assert.deepEqual(talks, ['pergunta', 'resposta'])
})

test('D1: Stop tardio de turno expirado não responde a outra mensagem', async () => {
    hub.sessions.queueOptions = { turnTimeoutMs: 300 }
    await register(46, 'Lento')
    const drops = []
    hub.sessions.on('hook_drop', d => d.petId === 46 && drops.push(d))
    const slow = await say(46, 'demora @@lento:700')
    hub.sessions.queueOptions = {}
    assert.equal(slow.status, 504)
    assert.match((await slow.json()).error, /demorou/)
    assert.equal(hub.registry.get(46).status, 'waiting') // sem travar a fila
    await new Promise(r => setTimeout(r, 700)) // o Stop tardio chega
    assert.equal(drops.length, 1)
    assert.match(drops[0].reason, /tardia/)
    const ok = await (await say(46, 'seguinte')).json()
    assert.equal(ok.full, 'eco: [chat] seguinte') // não herdou a resposta atrasada
})

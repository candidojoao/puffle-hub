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
const sleep = ms => new Promise(r => setTimeout(r, ms))
/** Espera a condição ficar verdadeira (até `ms`): robusto sob carga, ao contrário de um sleep fixo. */
async function waitFor(cond, ms = 8000) {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) {
        if (cond()) return true
        await sleep(40)
    }
    return cond()
}
const say = (petId, text) => fetch(`${base()}/bots/${petId}/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text }) }).then(r => r.json())

before(async () => {
    chmodSync(FAKE, 0o755)
    process.env.HUB_SECRET = SECRET
    config.secret = SECRET
    config.port = 26070 + Math.floor(Math.random() * 500)
    config.claudeBin = FAKE
    config.injectEnterDelayMs = 40
    config.headlessFallback = false
    config.sessionIdleMs = 700 // curto para o teste (padrão: 30 min)
    hub = createHub()
    await hub.listen()
    for (const [petId, name] of [[71, 'Ocioso'], [72, 'Observado']]) {
        const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'claude-code', role: 'r', workdir: '/tmp' }) })
        assert.equal(r.status, 201)
    }
})
after(async () => {
    delete process.env.HUB_SECRET
    config.sessionIdleMs = 1_800_000
    await hub.close()
})

test('sessão ociosa é encerrada e reabre sozinha na próxima mensagem (sem perder a mensagem)', async () => {
    const stops = []
    hub.sessions.on('idle_stop', e => stops.push(e.petId))
    assert.equal((await say(71, 'primeira')).full, 'eco: [chat] primeira')
    assert.equal(hub.sessions.has(71), true)
    assert.ok(await waitFor(() => !hub.sessions.has(71)), 'sessão encerrada por ociosidade')
    assert.ok(stops.includes(71))
    assert.equal(hub.registry.get(71).status, 'stopped')
    assert.equal((await say(71, 'segunda')).full, 'eco: [chat] segunda') // reabriu sob demanda
})

test('terminal aberto no jogo segura a sessão; ao fechar, ela volta a poder ser encerrada', async () => {
    await say(72, 'oi')
    const t = (await (await fetch(`${base()}/sessions/72/token`, { method: 'POST', headers: auth })).json()).token
    const ws = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/term/72?token=${t}`, { origin: `http://127.0.0.1:${config.port}` })
        w.on('open', () => resolve(w))
    })
    await sleep(1500)
    assert.equal(hub.sessions.has(72), true, 'com alguém olhando, não encerra')
    ws.close()
    assert.ok(await waitFor(() => !hub.sessions.has(72)), 'sem ninguém olhando e ociosa, encerra')
})

test('turno em andamento nunca é encerrado por ociosidade', async () => {
    process.env.FAKE_WORK_MS = '1400'
    const reply = await say(71, 'trabalho longo') // dura mais que o limite de ociosidade
    delete process.env.FAKE_WORK_MS
    assert.equal(reply.full, 'eco: [chat] trabalho longo')
})

test('teto de sessões: ao passar do limite encerra a ociosa mais antiga; todas ocupadas -> erro claro', async () => {
    const old = config.maxSessions
    config.maxSessions = 2
    config.sessionIdleMs = 60_000 // sem a faxina por ociosidade atrapalhando
    try {
        for (const [petId, name] of [[73, 'A'], [74, 'B'], [75, 'C']]) {
            await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'claude-code', role: 'r', workdir: '/tmp' }) })
        }
        // limpa o que sobrou dos testes anteriores
        for (const id of [...hub.sessions.sessions.keys()]) { hub.sessions.stop(id) }
        await sleep(400)
        const evicted = []
        hub.sessions.on('evicted', e => evicted.push(e.petId))
        await say(73, 'um'); await sleep(30)
        await say(74, 'dois'); await sleep(30)
        assert.equal(hub.sessions.sessions.size, 2)
        assert.equal((await say(75, 'tres')).full, 'eco: [chat] tres') // abriu vaga encerrando a mais antiga (73)
        assert.deepEqual(evicted, [73])
        assert.equal(hub.sessions.has(73), false)
        assert.equal(hub.sessions.has(75), true)
        // todas ocupadas: 74 e 75 trabalhando, pedido para abrir o 73 é recusado
        process.env.FAKE_WORK_MS = '900'
        const busy = [say(74, 'longo 1'), say(75, 'longo 2')]
        await sleep(250)
        const refused = await fetch(`${base()}/bots/73/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'cabe?' }) })
        assert.equal(refused.status, 503)
        assert.match((await refused.json()).error, /limite de 2 sessões/)
        await Promise.all(busy)
        delete process.env.FAKE_WORK_MS
    } finally {
        config.maxSessions = old
    }
})

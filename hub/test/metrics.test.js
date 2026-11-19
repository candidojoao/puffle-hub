import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'
import { lastContextTokens, lastContextTokensFromFile } from '../src/transcript.js'

const SECRET = 'segredo-de-teste-123456'
const FAKE = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url))
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }

const line = (type, usage) => JSON.stringify({ type, message: { role: type, usage } })

before(async () => {
    chmodSync(FAKE, 0o755)
    process.env.HUB_SECRET = SECRET
    config.secret = SECRET
    config.port = 27070 + Math.floor(Math.random() * 500)
    config.claudeBin = FAKE
    config.injectEnterDelayMs = 40
    config.headlessFallback = false
    config.contextWindow = 200_000
    hub = createHub()
    await hub.listen()
    const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 81, name: 'Metrico', provider: 'claude-code', role: 'r', workdir: '/tmp' }) })
    assert.equal(r.status, 201)
})
after(async () => {
    delete process.env.HUB_SECRET
    await hub.close()
})

test('contexto = input + cache lido + cache criado da ÚLTIMA mensagem do assistente com usage', () => {
    const jsonl = [
        line('user', { input_tokens: 999 }), // não é do assistente
        line('assistant', { input_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 5, output_tokens: 50 }),
        line('assistant', { input_tokens: 20, cache_read_input_tokens: 3000, cache_creation_input_tokens: 80, output_tokens: 7 }),
        'linha quebrada {',
        JSON.stringify({ type: 'assistant', message: { role: 'assistant' } }) // sem usage: ignorada
    ].join('\n')
    assert.equal(lastContextTokens(jsonl), 20 + 3000 + 80)
    assert.equal(lastContextTokens(''), null)
    assert.equal(lastContextTokens(line('user', { input_tokens: 5 })), null)
})

test('lê só o final do arquivo (transcript grande) e tolera arquivo ausente', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tr-'))
    const f = join(dir, 't.jsonl')
    const filler = line('assistant', { input_tokens: 1 }) + '\n'
    writeFileSync(f, filler.repeat(2000) + line('assistant', { input_tokens: 7, cache_read_input_tokens: 93 }) + '\n')
    assert.equal(lastContextTokensFromFile(f, 4096), 100)
    assert.equal(lastContextTokensFromFile(join(dir, 'nao-existe.jsonl')), null)
})

test('métricas do bot: turnos, duração do último turno e contexto vindo do hook Stop', async () => {
    const empty = await (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    assert.equal(empty.turns, 0)
    assert.equal(empty.contextPct, null)
    assert.equal(empty.running, false)

    const reply = await (await fetch(`${base()}/bots/81/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'oi' }) })).json()
    assert.equal(reply.full, 'eco: [chat] oi')
    const m1 = await (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    assert.equal(m1.turns, 1)
    assert.ok(m1.lastMs >= 0 && m1.lastAt > 0)
    assert.equal(m1.running, true)

    // o hook Stop do Claude traz context_tokens: 50.000 de 200.000 = 25%
    hub.sessions.hook(81, { event: 'Stop', prompt_id: 'inexistente', context_tokens: 50_000, last_assistant_message: 'x' })
    const m2 = await (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    assert.equal(m2.contextTokens, 50_000)
    assert.equal(m2.contextPct, 25)
    assert.equal(m2.contextWindow, 200_000)
})

test('a rota de métricas exige o segredo e o percentual nunca passa de 100', async () => {
    assert.equal((await fetch(`${base()}/bots/81/metrics`)).status, 401)
    hub.sessions.hook(81, { event: 'Stop', prompt_id: 'x', context_tokens: 900_000 })
    const m = await (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    assert.equal(m.contextPct, 100)
})

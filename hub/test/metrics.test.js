import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'
import { codexContext, codexContextFromSession, findCodexRollout, lastContextTokens, lastContextTokensFromFile } from '../src/transcript.js'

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
    const get = async () => (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    const empty = await get()
    assert.equal(empty.turns, 0, `métricas iniciais: ${JSON.stringify(empty)}`)
    assert.equal(empty.contextPct, null)
    assert.equal(empty.running, false)

    const res = await fetch(`${base()}/bots/81/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'oi' }) })
    const reply = await res.json()
    assert.equal(reply.full, 'eco: [chat] oi', `resposta do bot (HTTP ${res.status}): ${JSON.stringify(reply)}`)
    const m1 = await get()
    assert.equal(m1.turns, 1, `métricas depois de 1 turno: ${JSON.stringify(m1)}`)
    assert.ok(m1.lastMs >= 0 && m1.lastAt > 0, `duração/horário do último turno: ${JSON.stringify(m1)}`)
    assert.equal(m1.running, true, `sessão deveria estar viva: ${JSON.stringify(m1)}`)

    // o hook Stop do Claude traz context_tokens: 50.000 de 200.000 = 25%
    hub.sessions.hook(81, { event: 'Stop', prompt_id: 'inexistente', context_tokens: 50_000, last_assistant_message: 'x' })
    const m2 = await get()
    assert.equal(m2.contextTokens, 50_000, `métricas depois do hook: ${JSON.stringify(m2)}`)
    assert.equal(m2.contextPct, 25, `métricas depois do hook: ${JSON.stringify(m2)}`)
    assert.equal(m2.contextWindow, 200_000)
})

test('a rota de métricas exige o segredo e o percentual nunca passa de 100', async () => {
    assert.equal((await fetch(`${base()}/bots/81/metrics`)).status, 401)
    hub.sessions.hook(81, { event: 'Stop', prompt_id: 'x', context_tokens: 900_000 })
    const m = await (await fetch(`${base()}/bots/81/metrics`, { headers: auth })).json()
    assert.equal(m.contextPct, 100)
})

test('Codex: contexto do último token_count do rollout (prompt do último chamado e janela do modelo)', () => {
    const tc = (input, window) => JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: input, total_tokens: input + 5 }, total_token_usage: { input_tokens: 99999 }, model_context_window: window } } })
    const jsonl = [tc(1000, 258400), JSON.stringify({ type: 'event_msg', payload: { type: 'agent_message' } }), tc(12080, 258400), 'quebrada {'].join('\n')
    assert.deepEqual(codexContext(jsonl), { tokens: 12080, window: 258400 })
    assert.equal(codexContext(''), null)
    assert.equal(codexContext(JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: null } })), null)
})

test('Codex: acha o rollout pelo id (UUID) e recusa ids que não são UUID', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cxs-'))
    const id = '01a1f218-d7f9-7042-9db2-74936ea31de5'
    const day = join(dir, '2026', '11', '19')
    mkdirSync(day, { recursive: true })
    const file = join(day, `rollout-2026-11-19T01-37-56-${id}.jsonl`)
    writeFileSync(file, JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 4242 }, model_context_window: 100000 } } }) + '\n')
    assert.equal(findCodexRollout(id, dir), file)
    assert.deepEqual(codexContextFromSession(id, dir), { tokens: 4242, window: 100000 })
    assert.equal(findCodexRollout('00000000-0000-0000-0000-000000000000', dir), null)
    assert.equal(findCodexRollout('../../etc/passwd', dir), null) // id vira parte de nome de arquivo: nunca aceita caminhos
})

test('métricas do Codex: a janela vem do próprio Codex (não do CONTEXT_WINDOW do Claude)', async () => {
    await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId: 82, name: 'MetCx', provider: 'codex', role: 'r', workdir: '/tmp' }) })
    hub.sessions.hook(82, { event: 'codex-notify', session_id: 'abc-123-def', context_tokens: 64_600, context_window: 258_400, last_assistant_message: 'x' })
    const m = await (await fetch(`${base()}/bots/82/metrics`, { headers: auth })).json()
    assert.equal(m.contextTokens, 64_600)
    assert.equal(m.contextWindow, 258_400)
    assert.equal(m.contextPct, 25)
})

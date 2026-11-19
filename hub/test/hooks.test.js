import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../src/config.js'
import { lastAssistantText } from '../src/transcript.js'
import { writeBotSettings, hookEnv } from '../src/launch.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
const SCRIPT = fileURLToPath(new URL('../hooks/claude-hook.mjs', import.meta.url))
const NOTIFY = fileURLToPath(new URL('../hooks/codex-notify.mjs', import.meta.url))
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }

before(async () => {
    config.secret = SECRET
    config.port = 19070 + Math.floor(Math.random() * 500)
    hub = createHub()
    await hub.listen()
    for (const [petId, name] of [[31, 'Alfa'], [32, 'Beta']]) {
        const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'claude-code', role: 'r' }) })
        assert.equal(r.status, 201)
    }
})
after(() => hub.close())

/** Roda um script de hook como o CLI faria; devolve { code, stdout, ms }. */
function run(script, { args = [], stdin = '', env = {} }) {
    return new Promise(resolve => {
        const t0 = Date.now()
        const child = spawn(process.execPath, [script, ...args], { env: { PATH: process.env.PATH, ...env } })
        let stdout = ''
        child.stdout.on('data', d => { stdout += d })
        child.on('close', code => resolve({ code, stdout, ms: Date.now() - t0 }))
        child.stdin.end(stdin)
    })
}

const nextHook = () => new Promise(resolve => hub.sessions.once('hook', resolve))

test('transcript: pega a última mensagem do assistente com texto, ignorando tool_use e thinking', () => {
    const jsonl = [
        { type: 'user', message: { role: 'user', content: 'oi' } },
        { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'primeira' }] } },
        { type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'Resposta final com acentos: ação.' }, { type: 'text', text: 'Segundo bloco.' }] } },
        { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: {} }] } },
        { type: 'system', subtype: 'x' },
        'linha quebrada {'
    ].map(l => typeof l === 'string' ? l : JSON.stringify(l)).join('\n')
    assert.equal(lastAssistantText(jsonl), 'Resposta final com acentos: ação.\nSegundo bloco.')
    assert.equal(lastAssistantText(''), '')
    assert.equal(lastAssistantText('{"type":"user"}'), '')
})

test('endpoint de hook: token do próprio bot; outro bot, HUB_SECRET e GET são recusados', async () => {
    const [a, b] = [hub.registry.get(31), hub.registry.get(32)]
    const post = (petId, token) => fetch(`${base()}/hooks/${petId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{"event":"Stop"}'
    })
    assert.equal((await post(31, b.hookToken)).status, 401) // token de outro bot
    assert.equal((await post(31, SECRET)).status, 401) // HUB_SECRET não vale como token de hook
    assert.equal((await post(31, a.mcpToken)).status, 401) // token MCP não vale
    assert.equal((await fetch(`${base()}/hooks/31`)).status, 405)
    const pending = nextHook()
    assert.equal((await post(31, a.hookToken)).status, 200)
    assert.equal((await pending).petId, 31)
})

test('script Claude: Stop sem last_assistant_message lê o transcript; exit 0 e stdout vazio', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hook-'))
    const transcript = join(dir, 't.jsonl')
    writeFileSync(transcript, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'do transcript' }] } }) + '\n')
    const bot = hub.registry.get(31)
    const pending = nextHook()
    const r = await run(SCRIPT, {
        stdin: JSON.stringify({ hook_event_name: 'Stop', session_id: 's1', prompt_id: 'p9', transcript_path: transcript }),
        env: { HUB_HOOK_URL: `${base()}/hooks/31`, HUB_HOOK_TOKEN: bot.hookToken }
    })
    assert.equal(r.code, 0)
    assert.equal(r.stdout, '')
    const got = await pending
    assert.deepEqual([got.event, got.prompt_id, got.last_assistant_message], ['Stop', 'p9', 'do transcript'])
})

test('script Claude: usa last_assistant_message do payload e repassa UserPromptSubmit', async () => {
    const bot = hub.registry.get(31)
    const env = { HUB_HOOK_URL: `${base()}/hooks/31`, HUB_HOOK_TOKEN: bot.hookToken }
    let pending = nextHook()
    await run(SCRIPT, { stdin: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt_id: 'p1', prompt: '[chat] oi' }), env })
    let got = await pending
    assert.deepEqual([got.event, got.prompt_id, got.prompt], ['UserPromptSubmit', 'p1', '[chat] oi'])
    pending = nextHook()
    await run(SCRIPT, { stdin: JSON.stringify({ hook_event_name: 'Stop', prompt_id: 'p1', last_assistant_message: 'direto' }), env })
    got = await pending
    assert.equal(got.last_assistant_message, 'direto')
})

test('script Claude: Hub fora do ar, entrada inválida e sem env -> exit 0, stdout vazio, rápido', async () => {
    for (const [stdin, env] of [
        [JSON.stringify({ hook_event_name: 'Stop' }), { HUB_HOOK_URL: 'http://127.0.0.1:1/hooks/1', HUB_HOOK_TOKEN: 'x' }],
        ['isto não é json', { HUB_HOOK_URL: `${base()}/hooks/31`, HUB_HOOK_TOKEN: 'x' }],
        ['{}', {}]
    ]) {
        const r = await run(SCRIPT, { stdin, env })
        assert.equal(r.code, 0)
        assert.equal(r.stdout, '')
        assert.ok(r.ms < 5000)
    }
})

test('script Codex notify: lê o JSON do último argumento (aceita as duas grafias)', async () => {
    const bot = hub.registry.get(32)
    const env = { HUB_HOOK_URL: `${base()}/hooks/32`, HUB_HOOK_TOKEN: bot.hookToken }
    let pending = nextHook()
    let r = await run(NOTIFY, { args: [JSON.stringify({ type: 'agent-turn-complete', 'turn-id': 't1', 'last-assistant-message': 'oi do codex' })], env })
    assert.equal(r.code, 0)
    assert.equal(r.stdout, '')
    let got = await pending
    assert.deepEqual([got.event, got.turn_id, got.last_assistant_message], ['codex-notify', 't1', 'oi do codex'])
    pending = nextHook()
    await run(NOTIFY, { args: [JSON.stringify({ type: 'agent-turn-complete', last_assistant_message: 'snake' })], env })
    assert.equal((await pending).last_assistant_message, 'snake')
})

test('settings por bot: 0600, três hooks, node absoluto e caminho entre aspas', () => {
    const bot = hub.registry.get(31)
    const file = writeBotSettings(bot)
    assert.equal(statSync(file).mode & 0o777, 0o600)
    const s = JSON.parse(readFileSync(file, 'utf8'))
    assert.deepEqual(Object.keys(s.hooks).sort(), ['SessionStart', 'Stop', 'UserPromptSubmit'])
    const cmd = s.hooks.Stop[0].hooks[0].command
    assert.ok(cmd.startsWith(`"${process.execPath}" "`) && cmd.endsWith('claude-hook.mjs"'))
    const env = hookEnv(bot)
    assert.equal(env.HUB_HOOK_TOKEN, bot.hookToken)
    assert.ok(!Object.values(env).includes(SECRET)) // HUB_SECRET fora do ambiente do bot
    assert.ok(!JSON.stringify(s).includes(bot.hookToken)) // token não vai no arquivo de settings
})

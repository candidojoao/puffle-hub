import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BotRegistry } from '../src/registry.js'
import { SessionManager } from '../src/sessions.js'
import { ptyArgs } from '../src/adapters/claude-code.js'
import { ptyArgs as codexArgs } from '../src/adapters/codex.js'

function setup() {
    const registry = new BotRegistry()
    const sessions = new SessionManager(registry)
    clearInterval(sessions.reaper)
    registry.register({ petId: 1, userId: 7, name: 'Cla', provider: 'claude-code', role: 'r', workdir: '/tmp' })
    registry.register({ petId: 2, userId: 7, name: 'Cdx', provider: 'codex', role: 'r', workdir: '/tmp' })
    return { registry, sessions }
}

test('o id da conversa do Claude vem dos hooks (SessionStart, UserPromptSubmit, Stop) e fica no bot', () => {
    const { registry, sessions } = setup()
    assert.equal(registry.get(1).sessionId, null)
    sessions.hook(1, { event: 'SessionStart', session_id: 'sess-1' })
    assert.equal(registry.get(1).sessionId, 'sess-1')
    sessions.hook(1, { event: 'Stop', session_id: 'sess-2', last_assistant_message: 'x' })
    assert.equal(registry.get(1).sessionId, 'sess-2')
    // eventos que não são do Claude (ou sem id) não mexem
    sessions.hook(1, { event: 'codex-notify', last_assistant_message: 'y' })
    sessions.hook(1, { event: 'Stop' })
    assert.equal(registry.get(1).sessionId, 'sess-2')
})

test('Codex: o id (thread-id do notify) é guardado só por codex-notify; eventos do Claude não valem', () => {
    const { registry, sessions } = setup()
    sessions.hook(2, { event: 'SessionStart', session_id: 'x' }) // evento do Claude em bot Codex: ignorado
    assert.equal(registry.get(2).sessionId, null)
    sessions.hook(2, { event: 'codex-notify', session_id: 'thread-7', last_assistant_message: 'ok' })
    assert.equal(registry.get(2).sessionId, 'thread-7')
    sessions.hook(1, { event: 'codex-notify', session_id: 'nao-vale' }) // notify em bot Claude: ignorado
    assert.equal(registry.get(1).sessionId, null)
})

test('Codex com id guardado abre com `resume <id>` mantendo as opções; sem id, igual a antes', () => {
    const bot = setup().registry.get(2)
    const fresh = codexArgs(bot, { mcpUrl: 'http://x/mcp' })
    assert.ok(!fresh.includes('resume'))
    bot.sessionId = 'thread-7'
    const resumed = codexArgs(bot, { mcpUrl: 'http://x/mcp' })
    assert.equal(resumed[0], 'resume')
    assert.equal(resumed.at(-1), 'thread-7')
    assert.ok(resumed.includes('-c') && resumed.some(a => a.startsWith('notify=')))
})

test('com id guardado o Claude é aberto com --resume; sem id, não', () => {
    const { registry } = setup()
    const bot = registry.get(1)
    assert.ok(!ptyArgs(bot, {}).includes('--resume'))
    bot.sessionId = 'sess-9'
    const args = ptyArgs(bot, {})
    assert.deepEqual(args.slice(0, 2), ['--resume', 'sess-9'])
})

test('o id da conversa nunca aparece nas respostas JSON do Hub', () => {
    const { registry } = setup()
    registry.get(1).sessionId = 'segredo-de-sessao'
    assert.ok(!JSON.stringify(registry.list()).includes('segredo-de-sessao'))
})

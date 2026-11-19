import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { config } from '../src/config.js'
import { TaskManager } from '../src/tasks.js'
import { sanitizeOutput } from '../src/mcp.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
let hub
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }

async function register(petId, name, role = 'teste') {
    const r = await fetch(`${base()}/bots`, { method: 'POST', headers: auth, body: JSON.stringify({ petId, name, provider: 'claude-code', role, workdir: '/tmp' }) })
    assert.equal(r.status, 201)
}

async function mcp(token, method, params, id = 1) {
    const r = await fetch(`${base()}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params })
    })
    return { status: r.status, body: r.status === 200 ? await r.json() : null }
}

const tool = (token, name, args) => mcp(token, 'tools/call', { name, arguments: args }).then(r => r.body.result)
const text = result => result.content[0].text

before(async () => {
    config.secret = SECRET
    config.headlessFallback = true // estes testes cobrem o caminho de fallback (headless) com adapter falso
    config.port = 18070 + Math.floor(Math.random() * 500)
    hub = createHub()
    await hub.listen()
    await register(11, 'Maestro', 'orquestrador')
    await register(12, 'Revisor', 'code reviewer')
})
after(() => hub.close())

const tokenOf = petId => hub.registry.get(petId).mcpToken

test('TaskManager: autoenvio, ciclo, saltos, mensagens e timeout', () => {
    let now = 0
    const tm = new TaskManager({ maxHops: 2, maxMessages: 3, timeoutMs: 1000, now: () => now })
    const t = tm.create(1)
    assert.match(tm.enter(t, 1, 1).error, /si mesmo/)
    assert.equal(tm.enter(t, 1, 2).ok, true)
    assert.match(tm.enter(t, 2, 1).error, /ciclo/) // 1 está ocupado
    assert.equal(tm.enter(t, 2, 3).ok, true) // profundidade 2
    assert.match(tm.enter(t, 3, 4).error, /saltos/) // profundidade 3 > 2
    tm.leave(t, 3)
    assert.equal(tm.enter(t, 1, 5).ok, true) // 3ª mensagem
    assert.match(tm.enter(t, 1, 6).error, /mensagens/)
    now = 2000
    assert.match(tm.enter(t, 1, 7).error, /tempo/)
    assert.match(tm.enter(t, 1, 8).error, /encerrada/)
})

test('MCP: sem token ou com token inválido -> 401; GET -> 405', async () => {
    assert.equal((await mcp(undefined, 'ping')).status, 401)
    assert.equal((await mcp('errado', 'ping')).status, 401)
    assert.equal((await fetch(`${base()}/mcp`)).status, 405)
})

test('MCP: initialize, tools/list e listar_bots', async () => {
    const token = tokenOf(11)
    const init = (await mcp(token, 'initialize', { protocolVersion: '2025-06-18' })).body.result
    assert.equal(init.serverInfo.name, 'puffle-hub')
    assert.equal(init.protocolVersion, '2025-06-18')
    const list = (await mcp(token, 'tools/list')).body.result.tools.map(t => t.name)
    assert.deepEqual(list, ['listar_bots', 'enviar_para_bot', 'ler_saida'])
    const bots = JSON.parse(text(await tool(token, 'listar_bots', {})))
    assert.deepEqual(bots.map(b => b.nome).sort(), ['Maestro', 'Revisor'])
    assert.equal(bots.find(b => b.nome === 'Maestro').voce, true)
})

test('segredos internos não aparecem nas respostas da API', async () => {
    const body = await (await fetch(`${base()}/bots`, { headers: auth })).text()
    assert.ok(!body.includes('mcpToken') && !body.includes(tokenOf(11)))
})

test('enviar_para_bot fora de uma tarefa é recusado', async () => {
    const r = await tool(tokenOf(11), 'enviar_para_bot', { nome: 'Revisor', mensagem: 'oi' })
    assert.equal(r.isError, true)
    assert.match(text(r), /não está atendendo uma tarefa/)
})

test('delegação: Maestro -> Revisor -> resposta volta, com eventos talk e UTF-8', async () => {
    const talks = []
    hub.orchestrator.on('talk', t => talks.push(t))
    hub.sessions.adapters['claude-code'] = {
        async runHeadless(bot, msg) {
            if (bot.name === 'Maestro') {
                const r = await tool(bot.mcpToken, 'enviar_para_bot', { nome: 'revisor', mensagem: 'revise a função ação' })
                return { short: 'feito', full: `Revisor disse: ${text(r)}` }
            }
            return { short: 'ok', full: `revisado (${msg})` }
        }
    }
    const r = await fetch(`${base()}/bots/11/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'peça uma revisão' }) })
    assert.equal(r.status, 200)
    const reply = await r.json()
    assert.match(reply.full, /revisado \(\[Mensagem de Maestro \(orquestrador\)\] revise a função ação\)/)
    assert.deepEqual(talks.map(t => [t.tipo, t.de, t.para]), [['pergunta', 11, 12], ['resposta', 12, 11]])
    assert.equal(hub.orchestrator.botTask.size, 0) // tarefa encerrada e limpa
})

test('ciclo A->B->A é cortado e o bot recebe o motivo', async () => {
    let seen
    hub.sessions.adapters['claude-code'] = {
        async runHeadless(bot) {
            if (bot.name === 'Maestro') {
                const r = await tool(bot.mcpToken, 'enviar_para_bot', { nome: 'Revisor', mensagem: 'ping' })
                return { short: 'fim', full: text(r) }
            }
            seen = await tool(bot.mcpToken, 'enviar_para_bot', { nome: 'Maestro', mensagem: 'volta' })
            return { short: 'b', full: 'b terminou' }
        }
    }
    const r = await fetch(`${base()}/bots/11/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'x' }) })
    assert.equal(r.status, 200)
    assert.equal(seen.isError, true)
    assert.match(text(seen), /ciclo/)
})

test('bot ocupado retorna 409 e o token de um bot não age como outro', async () => {
    hub.registry.get(12).status = 'working'
    hub.sessions.adapters['claude-code'] = { async runHeadless() { return { short: 'x', full: 'x' } } }
    const r = await fetch(`${base()}/bots/12/messages`, { method: 'POST', headers: auth, body: JSON.stringify({ text: 'oi' }) })
    assert.equal(r.status, 409)
    hub.registry.get(12).status = 'stopped'
    // o Revisor (sem tarefa) usando seu token não consegue falar em nome do Maestro
    const x = await tool(tokenOf(12), 'enviar_para_bot', { nome: 'Maestro', mensagem: 'oi' })
    assert.equal(x.isError, true)
})

test('teto de mensagens da tarefa: o bot recebe o erro E o usuário recebe o evento task_limit', async () => {
    const avisos = []
    hub.orchestrator.on('task_limit', a => avisos.push(a))
    const task = hub.tasks.create(11)
    task.messages = hub.tasks.maxMessages // já no teto
    hub.orchestrator.botTask.set(11, task)
    await assert.rejects(
        hub.orchestrator.delegate(hub.registry.get(11), 'Revisor', 'mais uma'),
        /Recusado: limite de \d+ mensagens atingido/
    )
    hub.orchestrator.botTask.delete(11)
    assert.equal(avisos.length, 1)
    assert.match(avisos[0].motivo, /mensagens/)
    assert.equal(avisos[0].raiz, 11)
})

test('ler_saida remove ANSI e segredos e respeita limites', async () => {
    assert.equal(sanitizeOutput('\x1b[31mvermelho\x1b[0m'), 'vermelho')
    const dirty = sanitizeOutput('key sk-abcdefghijklmnop1234 e Bearer abcdefghijklmnopqrstuv e token=xyz123')
    assert.ok(!dirty.includes('sk-abc') && !dirty.includes('abcdefghijklmnopqrstuv') && !dirty.includes('xyz123'))
    const r = await tool(tokenOf(11), 'ler_saida', { nome: 'Revisor' })
    assert.match(text(r), /sem saída de terminal/)
    const nf = await tool(tokenOf(11), 'ler_saida', { nome: 'Fantasma' })
    assert.equal(nf.isError, true)
})

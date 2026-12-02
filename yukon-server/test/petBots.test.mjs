// puffle-hub: testes da adoção com bot (F2). Rodar: node --test test/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { AdoptError, HubClient, adoptWithBot, parseBotMessage, validateBot } from '../src/utils/petBots.js'

const SECRET = 'segredo-do-hub-123456'
let hubServer, hubUrl, hubCalls, hubMode

before(async () => {
    hubServer = createServer((req, res) => {
        let body = ''
        req.on('data', d => { body += d })
        req.on('end', () => {
            hubCalls.push({ method: req.method, url: req.url, secret: req.headers['x-hub-secret'], body: body ? JSON.parse(body) : null })
            if (hubMode === 'recusa') { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end('{"error":"nome já usado"}') }
            res.writeHead(req.method === 'POST' ? 201 : 200, { 'Content-Type': 'application/json' })
            res.end('{}')
        })
    })
    await new Promise(r => hubServer.listen(0, '127.0.0.1', r))
    hubUrl = `http://127.0.0.1:${hubServer.address().port}`
})
after(() => hubServer.close())

/** Store falso que registra a transação (substitui o Sequelize). */
function fakeStore({ commitFails = false } = {}) {
    const log = []
    return {
        log,
        begin: async () => {
            log.push('begin')
            return {
                createPet: async data => { log.push(['pet', data]); return { id: 501, ...data } },
                createBot: async (petId, bot) => { log.push(['bot', petId, bot]) },
                commit: async () => { log.push('commit'); if (commitFails) throw new Error('commit falhou') },
                rollback: async () => { log.push('rollback') }
            }
        }
    }
}
const validBot = { provider: 'claude-code', role: 'revisor de código', workdir: '/home/usuario/proj' }
const hub = () => new HubClient({ url: hubUrl, secret: SECRET })

test('validateBot: exige provedor, papel e caminho absoluto; normaliza', () => {
    assert.ok(validateBot(undefined).error)
    assert.ok(validateBot({ provider: 'gpt', role: 'x' }).error)
    assert.ok(validateBot({ provider: 'codex', role: '   ' }).error)
    assert.ok(validateBot({ provider: 'codex', role: 'x'.repeat(121) }).error)
    assert.ok(validateBot({ provider: 'codex', role: 'x', workdir: 'relativo/dir' }).error)
    assert.ok(validateBot({ provider: 'codex', role: 'x', config: [] }).error)
    assert.deepEqual(validateBot({ provider: 'grok', role: '  analista  ' }).bot, { provider: 'grok', role: 'analista', workdir: null, config: null })
    assert.deepEqual(validateBot({ provider: 'codex', role: 'r', workdir: '/tmp', config: { model: 'm' } }).bot.config, { model: 'm' })
})

test('adoção ok: cria puffle + pet_bots, registra no Hub com o segredo e confirma a transação', async () => {
    hubCalls = []; hubMode = 'ok'
    const store = fakeStore()
    const pet = await adoptWithBot({ store, hub: hub(), userId: 7, typeId: 2, name: 'Revisor', bot: validBot })
    assert.equal(pet.id, 501)
    assert.deepEqual(store.log.map(e => Array.isArray(e) ? e[0] : e), ['begin', 'pet', 'bot', 'commit'])
    assert.equal(hubCalls.length, 1)
    assert.equal(hubCalls[0].method, 'POST')
    assert.equal(hubCalls[0].url, '/bots')
    assert.equal(hubCalls[0].secret, SECRET)
    assert.deepEqual(hubCalls[0].body, { petId: 501, userId: 7, name: 'Revisor', provider: 'claude-code', role: 'revisor de código', workdir: '/home/usuario/proj', config: null })
})

test('adoção sem bot (ou bot inválido) é recusada e NADA é criado nem chamado', async () => {
    hubCalls = []; hubMode = 'ok'
    const store = fakeStore()
    for (const bot of [undefined, null, {}, { provider: 'x', role: 'y' }]) {
        await assert.rejects(adoptWithBot({ store, hub: hub(), userId: 7, typeId: 2, name: 'Rev', bot }), AdoptError)
    }
    assert.deepEqual(store.log, [])
    assert.equal(hubCalls.length, 0)
})

test('Hub desligado: a adoção falha com mensagem clara e a transação é desfeita (sem Pets/pet_bots)', async () => {
    hubCalls = []
    const store = fakeStore()
    const down = new HubClient({ url: 'http://127.0.0.1:1', secret: SECRET, timeoutMs: 1000 })
    await assert.rejects(adoptWithBot({ store, hub: down, userId: 7, typeId: 2, name: 'Rev', bot: validBot }), /Hub está indisponível/)
    const kinds = store.log.map(e => Array.isArray(e) ? e[0] : e)
    assert.deepEqual(kinds, ['begin', 'pet', 'bot', 'rollback'])
    assert.ok(!kinds.includes('commit'))
})

test('Hub recusa o bot: erro com o motivo e rollback', async () => {
    hubCalls = []; hubMode = 'recusa'
    const store = fakeStore()
    await assert.rejects(adoptWithBot({ store, hub: hub(), userId: 7, typeId: 2, name: 'Rev', bot: validBot }), /recusou o bot: nome já usado/)
    assert.deepEqual(store.log.map(e => Array.isArray(e) ? e[0] : e), ['begin', 'pet', 'bot', 'rollback'])
    assert.equal(hubCalls.filter(c => c.method === 'DELETE').length, 0) // o Hub não registrou: nada a remover
})

test('commit falha depois do Hub aceitar: o bot é removido do Hub (sem bot órfão)', async () => {
    hubCalls = []; hubMode = 'ok'
    const store = fakeStore({ commitFails: true })
    await assert.rejects(adoptWithBot({ store, hub: hub(), userId: 7, typeId: 2, name: 'Rev', bot: validBot }), /commit falhou/)
    assert.deepEqual(hubCalls.map(c => `${c.method} ${c.url}`), ['POST /bots', 'DELETE /bots/501'])
    assert.ok(store.log.includes('rollback'))
})

test('Hub não configurado no servidor: recusa antes de tocar no banco', async () => {
    const store = fakeStore()
    await assert.rejects(adoptWithBot({ store, hub: new HubClient({}), userId: 7, typeId: 2, name: 'Rev', bot: validBot }), /Hub não está configurado/)
    assert.deepEqual(store.log, [])
})

test('parseBotMessage: @nome + texto (UTF-8, várias linhas); formato errado vira erro', () => {
    assert.deepEqual(parseBotMessage('@Revisor olá, ação concluída'), { name: 'Revisor', text: 'olá, ação concluída' })
    assert.deepEqual(parseBotMessage('  @todos  linha 1\nlinha 2  '), { name: 'todos', text: 'linha 1\nlinha 2' })
    assert.equal(parseBotMessage('@Revisor').error, 'Use: @nome mensagem')
    assert.equal(parseBotMessage('@ texto').error, 'Use: @nome mensagem')
    assert.equal(parseBotMessage('sem arroba').error, 'Use: @nome mensagem')
    assert.equal(parseBotMessage(42).error, 'Use: @nome mensagem')
    assert.equal(parseBotMessage('@x ' + 'ü'.repeat(5000)).text.length, 5000) // texto longo
})

test('HubClient.json: devolve o corpo, aceita timeout próprio e erro vira AdoptError com o motivo', async () => {
    hubCalls = []; hubMode = 'ok'
    const body = await hub().json('POST', '/bots/9/messages', { text: 'oi' }, 3000)
    assert.deepEqual(body, {})
    assert.equal(hubCalls[0].url, '/bots/9/messages')
    hubMode = 'recusa'
    await assert.rejects(hub().json('POST', '/bots', {}), /recusou o bot: nome já usado/)
})

test('chapéu do puffle: só aceita a lista fechada (ou vazio = sem chapéu)', async () => {
    const { validateHat, botHats } = await import('../src/utils/petBots.js')
    for (const hat of botHats) assert.deepEqual(validateHat(hat), { hat })
    for (const vazio of [null, undefined, '']) assert.deepEqual(validateHat(vazio), { hat: null })
    for (const ruim of ['<script>', 'Cartola', 42, {}, ['coroa'], 'a'.repeat(50)]) assert.ok(validateHat(ruim).error, String(ruim))
})

test('validateBot converte caminho colado do Windows (WSL) para caminho Linux', () => {
    const unc = validateBot({ provider: 'claude-code', role: 'x', workdir: '\\\\wsl.localhost\\Ubuntu-24.04\\home\\usuario\\HUGE PROJECT\\puffle-hub' })
    assert.equal(unc.bot.workdir, '/home/usuario/HUGE PROJECT/puffle-hub')

    const drive = validateBot({ provider: 'codex', role: 'x', workdir: 'C:\\Users\\usuario\\proj' })
    assert.equal(drive.bot.workdir, '/mnt/c/Users/usuario/proj')

    assert.ok(validateBot({ provider: 'codex', role: 'x', workdir: 'relativo/pasta' }).error)
})

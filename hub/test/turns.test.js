import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TurnQueue } from '../src/turns.js'

/** Relógio manual: timers só disparam quando o teste manda. */
function fakeTimers() {
    let id = 0
    const pending = new Map()
    return {
        set: (fn, ms) => { pending.set(++id, { fn, ms }); return id },
        clear: handle => { pending.delete(handle) },
        fire(ms) { for (const [k, t] of [...pending]) if (t.ms === ms) { pending.delete(k); t.fn() } },
        count: () => pending.size
    }
}

function setup(opts = {}) {
    const timers = fakeTimers()
    const q = new TurnQueue({ turnTimeoutMs: 1000, ackTimeoutMs: 100, timers, ...opts })
    const injected = []
    const statuses = []
    const replies = []
    q.on('inject', e => injected.push(e))
    q.on('status', s => statuses.push(s))
    q.on('reply', r => replies.push(r))
    q.attach()
    return { q, timers, injected, statuses, replies }
}

test('só injeta quando o bot está pronto; antes disso a mensagem espera', () => {
    const { q, injected } = setup()
    q.enqueue('[chat] oi').catch(() => {})
    assert.equal(injected.length, 0)
    q.onReady()
    assert.equal(injected.length, 1)
    assert.equal(injected[0].text, '[chat] oi')
})

test('ordem FIFO e espera enquanto working', async () => {
    const { q, injected, statuses } = setup()
    q.onReady()
    const p1 = q.enqueue('[chat] A')
    const p2 = q.enqueue('[chat] B')
    const p3 = q.enqueue('[chat] C')
    assert.deepEqual(injected.map(e => e.text), ['[chat] A']) // B e C esperam
    q.onPromptSubmit('p-A', '[chat] A')
    assert.equal(q.status, 'working')
    assert.equal(injected.length, 1)
    q.onStop('p-A', 'resposta A')
    assert.deepEqual(injected.map(e => e.text), ['[chat] A', '[chat] B'])
    q.onPromptSubmit('p-B', '[chat] B'); q.onStop('p-B', 'resposta B')
    q.onPromptSubmit('p-C', '[chat] C'); q.onStop('p-C', 'resposta C')
    assert.deepEqual((await Promise.all([p1, p2, p3])).map(r => r.full), ['resposta A', 'resposta B', 'resposta C'])
    assert.equal(q.status, 'idle')
    assert.deepEqual(statuses.filter((s, i, a) => s !== a[i - 1]).slice(0, 3), ['idle', 'working', 'idle'])
})

test('correlação por prompt_id: Stop de outro id não fecha o turno', async () => {
    const { q, replies } = setup()
    q.onReady()
    const p = q.enqueue('[chat] pergunta')
    q.onPromptSubmit('p-1', '[chat] pergunta')
    assert.equal(q.onStop('p-OUTRO', 'intruso'), false)
    assert.equal(q.status, 'working')
    assert.equal(replies.length, 0)
    q.onStop('p-1', 'certa')
    assert.equal((await p).full, 'certa')
})

test('turno digitado direto no terminal coloca o bot em working até o Stop', () => {
    const { q, replies } = setup()
    q.onReady()
    q.onPromptSubmit('p-user', 'escreva um teste')
    assert.equal(q.status, 'working')
    q.onStop('p-user', 'feito')
    assert.equal(q.status, 'idle')
    assert.equal(replies[0].origin, 'terminal')
})

test('mensagem do chat durante turno do usuário espera o Stop', () => {
    const { q, injected } = setup()
    q.onReady()
    q.onPromptSubmit('p-user', 'trabalhando')
    q.enqueue('[chat] oi').catch(() => {})
    assert.equal(injected.length, 0)
    q.onStop('p-user', 'ok')
    assert.equal(injected.length, 1)
})

test('timeout de turno: rejeita com erro claro, status waiting e a fila segue', async () => {
    const { q, timers, injected } = setup()
    q.onReady()
    const p1 = q.enqueue('[chat] lenta')
    const p2 = q.enqueue('[chat] seguinte')
    q.onPromptSubmit('p-1', '[chat] lenta')
    timers.fire(1000)
    await assert.rejects(p1, /demorou/)
    assert.equal(injected.length, 2) // a fila não travou
    assert.equal(q.status, 'working') // a seguinte foi injetada
    q.onPromptSubmit('p-2', '[chat] seguinte')
    // Stop tardio do turno expirado NÃO responde à mensagem seguinte
    assert.equal(q.onStop('p-1', 'resposta atrasada'), false)
    q.onStop('p-2', 'resposta certa')
    assert.equal((await p2).full, 'resposta certa')
})

test('status fica waiting após timeout sem fila, e volta a idle no próximo turno concluído', async () => {
    const { q, timers } = setup()
    q.onReady()
    q.enqueue('[chat] x').catch(() => {})
    q.onPromptSubmit('p-1', '[chat] x')
    timers.fire(1000)
    assert.equal(q.status, 'waiting')
    q.onStop('p-1', 'tarde')
    assert.equal(q.status, 'waiting')
    q.enqueue('[chat] y').catch(() => {})
    q.onPromptSubmit('p-2', '[chat] y'); q.onStop('p-2', 'y ok')
    assert.equal(q.status, 'idle')
})

test('ack timeout: rejeita, status error, e não trava a fila', async () => {
    const { q, timers, injected } = setup()
    q.onReady()
    const p1 = q.enqueue('[chat] presa')
    const p2 = q.enqueue('[chat] depois')
    timers.fire(100)
    await assert.rejects(p1, /não confirmou/)
    assert.equal(injected.length, 2)
    assert.equal(q.status, 'working')
    void p2
})

test('sessão encerrada rejeita pendentes e muda para stopped', async () => {
    const { q } = setup()
    q.onReady()
    const p1 = q.enqueue('[chat] a')
    const p2 = q.enqueue('[chat] b')
    q.onPromptSubmit('p-1', '[chat] a')
    q.onExit('sessão encerrada')
    await assert.rejects(p1, /encerrada/)
    await assert.rejects(p2, /encerrada/)
    assert.equal(q.status, 'stopped')
    await assert.rejects(q.enqueue('x'), /não está ativa/)
})

test('sem ids (Codex): confirmInjected abre o turno e Stop fecha o mais antigo', async () => {
    const { q, injected } = setup({ useUps: false })
    q.onReady()
    const p = q.enqueue('[chat] oi')
    q.confirmInjected(injected[0])
    assert.equal(q.status, 'working')
    q.onStop(null, 'olá')
    assert.equal((await p).full, 'olá')
    q.onUserEnter()
    assert.equal(q.status, 'working') // usuário digitou direto
    q.onStop(null, 'feito')
    assert.equal(q.status, 'idle')
})

test('fila cheia é recusada', async () => {
    const { q } = setup({ maxQueue: 1 })
    q.enqueue('a').catch(() => {}) // não pronto: fica na fila
    await assert.rejects(q.enqueue('b'), /cheia/)
})

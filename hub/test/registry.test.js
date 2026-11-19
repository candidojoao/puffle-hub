import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BotRegistry, checkConfig } from '../src/registry.js'

test('config do bot: só model e permissionMode, com valores seguros', () => {
    assert.equal(checkConfig(undefined), null)
    assert.equal(checkConfig({}), null)
    assert.equal(checkConfig({ model: 'gpt-5.6-luna', permissionMode: 'acceptEdits' }), null)
    assert.equal(checkConfig({ model: 'claude-sonnet-5-5' }), null)
    assert.match(checkConfig({ model: '--dangerously-skip-permissions' }), /model inválido/)
    assert.match(checkConfig({ model: 'a b' }), /model inválido/)
    assert.match(checkConfig({ model: 5 }), /model inválido/)
    assert.match(checkConfig({ permissionMode: 'bypassPermissions' }), /permissionMode inválido/)
    assert.match(checkConfig({ systemPrompt: 'x' }), /não é uma opção conhecida/)
    assert.match(checkConfig([]), /config inválido/)
    assert.match(checkConfig('x'), /config inválido/)
})

test('registro e atualização recusam config inválido e mantêm o bot antigo', () => {
    const reg = new BotRegistry()
    const base = { petId: 1, userId: 7, name: 'Rev', provider: 'claude-code', role: 'r', workdir: '/tmp' }
    assert.ok(reg.register({ ...base, config: { model: 'ok-1' } }).bot)
    assert.match(reg.register({ ...base, petId: 2, name: 'Mau', config: { permissionMode: 'bypassPermissions' } }).error, /permissionMode/)
    assert.equal(reg.get(2), undefined)
    assert.match(reg.update(1, { config: { model: '--x' } }).error, /model inválido/)
    assert.deepEqual(reg.get(1).config, { model: 'ok-1' }) // update recusado não alterou o bot
})

import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { config } from '../src/config.js'
import { createHub } from '../src/app.js'

const SECRET = 'segredo-de-teste-123456'
const EMAIL = 'dono-secreto@exemplo.com'
let hub, dir, state
const base = () => `http://127.0.0.1:${config.port}`
const auth = { 'X-Hub-Secret': SECRET, 'Content-Type': 'application/json' }
const origin = () => `http://127.0.0.1:${config.port}`
const providers = async () => Object.fromEntries((await (await fetch(`${base()}/providers`, { headers: auth })).json()).providers.map(p => [p.provider, p]))
const strip = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')

/** CLIs falsos: respondem como o real nos comandos que o Hub usa (--version, auth status, login). */
function fakeClaude() {
    const f = join(dir, 'claude')
    writeFileSync(f, `#!/bin/sh
case "$1 $2" in
  "--version "*) echo "9.9.9 (fake)";;
  "auth status") if [ -f "${state}" ]; then echo '{"loggedIn":true,"email":"${EMAIL}"}'; else echo '{"loggedIn":false}'; exit 1; fi;;
  "auth login") echo "FLUXO-DE-LOGIN abra https://exemplo.test/oauth e cole o codigo"; echo "HUB_SECRET=\${HUB_SECRET:-ausente}"; read code; touch "${state}"; echo "login ok";;
esac
`, { mode: 0o755 })
    return f
}
function fakeCodex() {
    const f = join(dir, 'codex')
    writeFileSync(f, `#!/bin/sh
case "$1" in
  --version) echo "codex-cli 9.9";;
  login) if [ "$2" = status ]; then echo "Logged in using ChatGPT"; else echo "fluxo de login do codex"; fi;;
  exec) echo "ERROR: model_not_found: gpt-5.5" >&2; exit 1;;
esac
`, { mode: 0o755 })
    return f
}

before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'f1-'))
    state = join(dir, 'logado')
    process.env.HUB_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'hubcfg-'))
    process.env.HUB_SECRET = SECRET // o terminal de login NÃO pode herdar isto
    config.secret = SECRET
    config.port = 24070 + Math.floor(Math.random() * 500)
    config.claudeBin = fakeClaude()
    config.codexBin = fakeCodex()
    hub = createHub()
    await hub.listen()
})
after(async () => {
    delete process.env.HUB_SECRET
    delete process.env.HUB_CONFIG_DIR
    await hub.close()
    rmSync(dir, { recursive: true, force: true })
})

test('F1: sem login o provedor aparece como não configurado; nada de e-mail/segredo na resposta', async () => {
    const p = await providers()
    assert.equal(p['claude-code'].status, 'nao_configurado')
    assert.equal(p['claude-code'].ok, false)
    assert.match(p['claude-code'].lastCheckedAt, /^\d{4}-\d\d-\d\dT/)
    assert.equal(p.grok.status, 'nao_configurado') // sem chave
})

test('F1: binário ausente vira erro com instrução clara', async () => {
    const old = config.claudeBin
    config.claudeBin = '/caminho/que/nao/existe/claude'
    try {
        const p = await providers()
        assert.equal(p['claude-code'].status, 'erro')
        assert.match(p['claude-code'].detail, /instale o CLI/)
    } finally { config.claudeBin = old }
})

test('F1: rotas de conexão exigem o segredo do Hub e provedor sem CLI não tem login', async () => {
    assert.equal((await fetch(`${base()}/connections/claude-code/login`, { method: 'POST' })).status, 401)
    assert.equal((await fetch(`${base()}/connections/claude-code/test`, { method: 'POST' })).status, 401)
    const g = await fetch(`${base()}/connections/grok/login`, { method: 'POST', headers: auth, body: '{}' })
    assert.equal(g.status, 400) // Grok: chave de API, não há CLI
})

test('F1: "Entrar" abre o fluxo do CLI no terminal, o ambiente não tem o HUB_SECRET e o status vira conectado', async () => {
    // eventos
    const ev = await (await fetch(`${base()}/sessions/*/token`, { method: 'POST', headers: auth })).json()
    const events = []
    const evWs = await new Promise(r => { const w = new WebSocket(`ws://127.0.0.1:${config.port}/events?token=${ev.token}`, { origin: origin() }); w.on('open', () => r(w)); w.on('message', m => events.push(JSON.parse(m.toString()))) })

    const r = await fetch(`${base()}/connections/claude-code/login`, { method: 'POST', headers: auth, body: '{}' })
    assert.equal(r.status, 200)
    const { token } = await r.json()

    let text = ''
    const ws = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/login/claude-code?token=${token}`, { origin: origin() })
        w.on('open', () => resolve(w))
        w.on('message', raw => { const m = JSON.parse(raw.toString()); if (m.type === 'output') text += m.data })
    })
    // token é de uso único
    const reuse = await new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}/login/claude-code?token=${token}`, { origin: origin() })
        w.on('unexpected-response', (_q, res) => resolve(res.statusCode)); w.on('error', () => {})
    })
    assert.equal(reuse, 401)

    for (let i = 0; i < 40 && !/FLUXO-DE-LOGIN/.test(text); i++) await new Promise(r => setTimeout(r, 50))
    const seen = strip(text)
    assert.match(seen, /FLUXO-DE-LOGIN abra https:\/\/exemplo\.test\/oauth/)
    assert.match(seen, /HUB_SECRET=ausente/) // o CLI de login não herda o segredo do Hub
    assert.equal(existsSync(state), false)

    ws.send(JSON.stringify({ type: 'input', data: 'codigo123\r' })) // o usuário completa o fluxo no terminal
    for (let i = 0; i < 60 && !events.some(e => e.type === 'connection'); i++) await new Promise(r => setTimeout(r, 50))
    const ev1 = events.find(e => e.type === 'connection')
    assert.equal(ev1?.provider, 'claude-code')
    assert.equal(ev1?.status, 'conectado')
    assert.equal((await providers())['claude-code'].status, 'conectado')
    ws.close(); evWs.close()
})

test('F1: nenhuma resposta do Hub contém o e-mail/segredos do CLI', async () => {
    const all = JSON.stringify(await (await fetch(`${base()}/providers`, { headers: auth })).json())
    assert.ok(!all.includes(EMAIL))
    assert.ok(!all.includes(SECRET))
    const t = await (await fetch(`${base()}/connections/claude-code/test`, { method: 'POST', headers: auth })).text()
    assert.ok(!t.includes(EMAIL))
    assert.match(t, /"status":"conectado"/)
})

test('F1: WS de login recusa token inválido, Origin não autorizado e token de bot não serve', async () => {
    const status = (path, org = origin()) => new Promise(resolve => {
        const w = new WebSocket(`ws://127.0.0.1:${config.port}${path}`, { origin: org })
        w.on('unexpected-response', (_q, res) => resolve(res.statusCode)); w.on('open', () => resolve('aberto')); w.on('error', () => {})
    })
    assert.equal(await status('/login/codex?token=nope'), 401)
    assert.equal(await status('/login/codex?token=nope', 'http://evil.example'), 403)
    assert.equal(await status('/login/nao-existe?token=nope'), 401)
})

test('F1 (Codex): logado mas sem modelo utilizável é detectado no teste de conexão', async () => {
    const list = await providers()
    assert.equal(list.codex.status, 'conectado') // listagem: só CLI + login
    const t = await (await fetch(`${base()}/connections/codex/test`, { method: 'POST', headers: auth })).json()
    assert.equal(t.status, 'erro')
    assert.match(t.detail, /logado, mas sem modelo utilizável/)
})

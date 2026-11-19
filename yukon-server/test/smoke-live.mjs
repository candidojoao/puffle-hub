// puffle-hub: teste de fumaça ao vivo. Com Hub, servidor e MariaDB no ar (./dev.sh start):
//   node test/smoke-live.mjs            (de yukon-server/)
// Conversa com o servidor do jogo como o cliente (Socket.IO), usando um puffle descartável, e confere o resultado no Hub.
// Usa a conta de teste (usuário candidodev, senha em ~/.config/puffle-hub/dev-account.txt; SMOKE_USER/SMOKE_PASS sobrescrevem).
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

const require = createRequire(new URL('../../yukon/package.json', import.meta.url))
const { io } = require('socket.io-client')
const cfg = JSON.parse(readFileSync(new URL('../config/config.json', import.meta.url), 'utf8'))

const user = process.env.SMOKE_USER || 'candidodev'
const pass = process.env.SMOKE_PASS || readFileSync(`${homedir()}/.config/puffle-hub/dev-account.txt`, 'utf8').trim()
const origin = cfg.cors.origin
const hub = path => fetch(`${cfg.hub.url}${path}`, { headers: { 'X-Hub-Secret': cfg.hub.secret } }).then(r => r.json())
const sleep = ms => new Promise(r => setTimeout(r, ms))

const results = []
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK    ' : 'FALHOU'} - ${name}${extra ? ` (${extra})` : ''}`) }

function connect(port) {
    return new Promise((resolve, reject) => {
        const s = io(`http://127.0.0.1:${port}`, { transports: ['websocket'], extraHeaders: { origin } })
        s.on('connect', () => resolve(s))
        s.on('connect_error', e => reject(new Error(`sem conexão na porta ${port}: ${e.message}`)))
    })
}

/** Espera um evento do jogo (por action) por até `ms`; guarda tudo que chega em `inbox`. */
function waiter(socket) {
    const inbox = []
    socket.on('message', m => inbox.push(m))
    return async (action, ms = 8000, from = 0) => {
        const t0 = Date.now()
        while (Date.now() - t0 < ms) {
            const hit = inbox.slice(from).find(m => m.action === action)
            if (hit) return hit.args
            await sleep(50)
        }
        return null
    }
}

async function main() {
    // login
    const L = await connect(6111)
    const waitL = waiter(L)
    L.emit('message', { action: 'login', args: { username: user, password: pass } })
    const login = await waitL('login')
    check('login no servidor do jogo', login?.success === true, login?.message || '')
    if (!login?.success) return
    L.close()

    // mundo
    const B = await connect(6112)
    const wait = waiter(B)
    const send = (action, args = {}) => B.emit('message', { action, args })
    send('game_auth', { username: user, key: login.key, createToken: false })
    check('game_auth', (await wait('game_auth'))?.success === true)
    await sleep(300)
    send('join_server')
    check('entrou numa sala', !!(await wait('join_room', 10000)))

    // Hub, provedores, eventos e (após adoção) token do terminal
    send('get_providers')
    const prov = await wait('providers')
    check('get_providers devolve os provedores', Array.isArray(prov?.providers) && prov.providers.length === 3, prov?.error || '')
    send('hub_events')
    const ev = await wait('hub_events')
    check('hub_events devolve token e URL do /events', !!ev?.token && /\/events$/.test(ev?.url || ''), ev?.error || '')

    // adoção de um puffle descartável (Smoke) com bot
    const name = `Smk${Date.now() % 10000}`.replace(/[0-9]/g, c => 'abcdefghij'[c]) // só letras (regra do nome)
    send('adopt_pet', { typeId: 0, name, bot: { provider: 'claude-code', role: 'teste de fumaça', workdir: homedir() } })
    const adopted = await wait('adopt_pet', 10000)
    check('adoção com bot', !!adopted?.id, `petId ${adopted?.id}`)
    if (!adopted?.id) return
    const petId = adopted.id
    const inHub = async () => (await hub(`/bots/${petId}`)).bot
    const bot = await inHub()
    check('o Hub registrou o bot com o nome do puffle', bot?.name === name && bot?.status === 'stopped')

    send('bot_terminal', { petId })
    const term = await wait('bot_terminal')
    check('bot_terminal devolve token e URL do terminal', !!term?.token && /\/term\/\d+$/.test(term?.url || ''), term?.error || '')

    // renomear + trocar papel (Hub primeiro, depois banco)
    const newName = `${name}x`.slice(0, 11)
    send('bot_update', { petId, name: newName, bot: { provider: 'claude-code', role: 'papel novo', workdir: homedir() } })
    const upd = await wait('bot_update', 10000)
    check('bot_update (renomear + papel) confirmado', upd?.ok === true && upd?.name === newName, upd?.error || '')
    const after = await inHub()
    check('o Hub refletiu o novo nome e papel', after?.name === newName && after?.role === 'papel novo')

    // aposentar
    send('bot_retire', { petId })
    const retired = await wait('bot_retire', 10000)
    check('bot_retire confirmado', retired?.petId === petId)
    await sleep(500)
    const gone = await fetch(`${cfg.hub.url}/bots/${petId}`, { headers: { 'X-Hub-Secret': cfg.hub.secret } })
    check('o bot sumiu do Hub depois de aposentar', gone.status === 404)

    B.close()
}

main().catch(e => { console.error('ERRO:', e.message); process.exitCode = 2 }).finally(() => {
    console.log(results.every(Boolean) && results.length ? '\nTUDO OK' : '\nHA FALHAS (ou o teste não completou)')
    process.exit(results.every(Boolean) && results.length ? 0 : 1)
})

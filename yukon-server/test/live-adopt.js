// puffle-hub: validação ao vivo da adoção com bot (F2): código real do servidor + MariaDB real + Hub real.
// Rodar de yukon-server/ com o Hub no ar:  npx babel-node test/live-adopt.js
import Database from '@database/Database'
import PetCollection from '@database/collections/PetCollection'

const config = require('../config/config.json')
const hubFetch = (path, method = 'GET') => fetch(`${config.hub.url}${path}`, { method, headers: { 'X-Hub-Secret': config.hub.secret } })
const results = []
const check = (name, ok) => { results.push(ok); console.log(`${ok ? 'OK    ' : 'FALHOU'} - ${name}`) }

async function main() {
    const db = new Database(config.database)
    await db.sequelize.authenticate()
    const user = await db.users.create({ username: `lv${Date.now() % 1e9}`, password: 'x' })
    const mk = (hubCfg = config.hub) => {
        const sent = []
        const fake = { id: user.id, db, coins: 0, config: { ...config, hub: hubCfg }, handler: { error: e => console.error('erro do handler:', e) }, send: (a, d) => sent.push([a, d]), addSystemMail() {} }
        const pets = new PetCollection(fake, [])
        pets.stopPetUpdate()
        return { pets, sent }
    }
    const rows = async () => ({
        pets: await db.pets.count({ where: { userId: user.id } }),
        bots: await db.petBots.count({ include: [{ model: db.pets, where: { userId: user.id }, required: true }] })
    })
    const botInHub = async id => (await (await hubFetch('/bots')).json()).bots.some(b => b.petId === id)
    let petId

    try {
        // 1) adoção normal
        const a = mk()
        await a.pets.add(2, 'Revisor', { provider: 'claude-code', role: 'revisor de código', workdir: '/home/usuario/hub-validate', config: { model: 'x' } })
        const ok = a.sent.find(([act]) => act === 'adopt_pet')
        petId = ok?.[1].id
        check('adoção com bot envia adopt_pet com o id do puffle', !!petId)
        const r1 = await rows()
        check('Pets + pet_bots foram gravados no MariaDB (1 e 1)', r1.pets === 1 && r1.bots === 1)
        const row = await db.petBots.findOne({ where: { petId } })
        check('pet_bots guarda provedor, papel (UTF-8) e workdir', row?.provider === 'claude-code' && row.role === 'revisor de código' && row.workdir === '/home/usuario/hub-validate' && row.config?.model === 'x')
        check('o Hub registrou o bot com o mesmo petId', petId ? await botInHub(petId) : false)

        // 2) sem bot
        const b = mk()
        await b.pets.add(3, 'Sembot', undefined)
        check('sem bot: erro ao usuário e nada criado', b.sent[0]?.[0] === 'error' && (await rows()).pets === 1)

        // 3) Hub fora do ar
        const c = mk({ url: 'http://127.0.0.1:1', secret: config.hub.secret })
        await c.pets.add(4, 'Orfao', { provider: 'codex', role: 'qualquer' })
        const r3 = await rows()
        check('Hub fora: mensagem clara e rollback REAL no banco (nada de Pets/pet_bots novos)', /Hub está indisponível/.test(c.sent[0]?.[1]?.error || '') && r3.pets === 1 && r3.bots === 1)

        // 4) Hub recusa (workdir inválido não passa na validação do Hub? usa nome repetido)
        const d = mk()
        await d.pets.add(5, 'Revisor', { provider: 'claude-code', role: 'duplicado' })
        const r4 = await rows()
        check('Hub recusa (nome repetido do mesmo dono): rollback e nada novo no banco', /Hub recusou/.test(d.sent[0]?.[1]?.error || '') && r4.pets === 1 && r4.bots === 1)

        // 5) remover o puffle apaga o pet_bots (ON DELETE CASCADE)
        await db.pets.destroy({ where: { id: petId } })
        check('apagar o puffle remove o pet_bots (CASCADE)', (await db.petBots.count({ where: { petId } })) === 0)
    } finally {
        if (petId) await hubFetch(`/bots/${petId}`, 'DELETE')
        await db.users.destroy({ where: { id: user.id } })
        await db.sequelize.close()
    }
    console.log(results.every(Boolean) ? '\nTUDO OK' : '\nHA FALHAS')
    process.exit(results.every(Boolean) ? 0 : 1)
}

main().catch(e => { console.error(e); process.exit(2) })

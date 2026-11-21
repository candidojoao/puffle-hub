// puffle-hub: UI-10 — lista (e, com --clear, apaga) os cartões do sistema (sem remetente) de um usuário local.
// Uso (de yukon-server/):  npx babel-node utils/dev-mail.js <usuário> [--clear]
import Database from '@database/Database'

const config = require('../config/config.json')

async function main() {
    const username = process.argv[2]
    if (!username) {
        console.error('uso: npx babel-node utils/dev-mail.js <usuário> [--clear]')
        process.exit(1)
    }

    const db = new Database(config.database)
    const user = await db.users.findOne({ where: { username } })
    if (!user) {
        console.error(`usuário "${username}" não encontrado`)
        process.exit(2)
    }

    const rows = await db.postcards.findAll({ where: { userId: user.id }, raw: true })
    const byType = {}
    for (const r of rows) {
        const k = `${r.senderId == null ? 'sistema' : 'jogador'}:${r.postcardId}`
        byType[k] = (byType[k] || 0) + 1
    }
    console.log(`"${username}": ${rows.length} cartões (${rows.filter(r => !r.hasRead).length} não lidos)`, byType)

    if (process.argv.includes('--clear')) {
        const n = await db.postcards.destroy({ where: { userId: user.id, senderId: null } })
        console.log(`apagados ${n} cartões do sistema`)
    }

    await db.sequelize.close()
}

main().catch(e => { console.error(e); process.exit(3) })

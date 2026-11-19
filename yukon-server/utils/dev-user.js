// puffle-hub: cria (ou redefine a senha de) uma conta local de desenvolvimento, já que o upstream cria contas por PHP.
// Uso (de yukon-server/):  npx babel-node utils/dev-user.js <nome 4-12 caracteres> <senha>
import Database from '@database/Database'

const bcrypt = require('bcrypt')
const config = require('../config/config.json')

async function main() {
    const [username, password] = process.argv.slice(2)
    if (!username || username.length < 4 || username.length > 12 || !password || password.length < 3) {
        console.error('uso: npx babel-node utils/dev-user.js <nome 4-12> <senha>')
        process.exit(1)
    }
    const db = new Database(config.database)
    const hash = await bcrypt.hash(password, config.crypto.rounds)
    const existing = await db.users.findOne({ where: { username } })
    if (existing) {
        await existing.update({ password: hash })
        console.log(`conta "${username}" já existia: senha redefinida (id ${existing.id})`)
    } else {
        const user = await db.users.create({ username, password: hash, rank: 5, coins: 5000 })
        console.log(`conta "${username}" criada (id ${user.id})`)
    }
    await db.sequelize.close()
}

main().catch(e => { console.error(e.message || e); process.exit(2) })

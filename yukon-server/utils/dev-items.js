// puffle-hub: F7 — dá ao usuário local TODOS os itens de roupa que têm sprite na mídia convertida (R-A2: só aparece o que
// tem arte). Uso (de yukon-server/):  npx babel-node utils/dev-items.js <nome do usuário>
import fs from 'fs'
import path from 'path'

import Database from '@database/Database'

const config = require('../config/config.json')
const items = require('../data/items.json')

// as cores do pinguim (ids 1 a 17, tipo 1) são só tint: não têm sprite, mas precisam estar no inventário
const isBaseColor = id => items[id] && items[id].type === 1 && id <= 17

async function main() {
    const username = process.argv[2]
    if (!username) {
        console.error('uso: npx babel-node utils/dev-items.js <usuário>')
        process.exit(1)
    }

    const spritesDir = path.resolve(__dirname, '../../yukon/assets/media/clothing/sprites')
    const withSprite = new Set(
        fs.readdirSync(spritesDir).filter(f => /^\d+\.json$/.test(f)).map(f => parseInt(f))
    )

    const db = new Database(config.database)
    const user = await db.users.findOne({ where: { username } })
    if (!user) {
        console.error(`usuário "${username}" não encontrado`)
        process.exit(2)
    }

    const have = new Set((await db.inventories.findAll({ where: { userId: user.id }, attributes: ['itemId'], raw: true })).map(r => r.itemId))
    const ids = Object.keys(items).map(Number).filter(id => (withSprite.has(id) || isBaseColor(id)) && !have.has(id))

    if (ids.length) {
        await db.inventories.bulkCreate(ids.map(itemId => ({ userId: user.id, itemId })), { ignoreDuplicates: true })
    }

    console.log(`"${username}": +${ids.length} itens com sprite (já tinha ${have.size}; sprites locais: ${withSprite.size})`)
    await db.sequelize.close()
}

main().catch(e => { console.error(e.message || e); process.exit(3) })

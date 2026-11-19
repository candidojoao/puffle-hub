import Collection from '../Collection'
import Pets from '@database/models/Pets'

import { clamp } from '@utils/math'
import { isLength, isString } from '@utils/validation'
import { AdoptError, HubClient, adoptWithBot } from '@utils/petBots' // puffle-hub

import { pets } from '@data/data'


const feedPostcard = 110
const adoptPostcard = 111
const maxPets = 18
const invalidNameRegex = /[^a-z ]/i

// 3.6 minutes
const updatePetsInterval = 3.6 * 60000
const statLoss = 1

export default class PetCollection extends Collection {

    constructor(user, models) {
        super(user, models, 'pets', 'id')

        // First update happens immediately
        this.petUpdate = setTimeout(() => this.updatePets(), 1)
    }

    // puffle-hub: transação Sequelize usada por adoptWithBot (Pets + pet_bots + bot no Hub, tudo ou nada)
    botStore() {
        return {
            begin: async () => {
                const t = await this.db.sequelize.transaction()
                return {
                    createPet: data => this.model.create(data, { transaction: t }),
                    createBot: (petId, bot) => this.db.petBots.create({ petId, ...bot }, { transaction: t }),
                    commit: () => t.commit(),
                    rollback: () => t.rollback()
                }
            }
        }
    }

    async add(typeId, name, bot) {
        if (this.count >= maxPets || !(typeId in pets)) {
            return
        }

        if (!this.checkName(name)) {
            this.user.send('error', { error: 'Sorry, this name is not available. Please try again' })
            return
        }

        // puffle-hub: adoção gratuita (uso local): sem custo em moedas e sem restrição de membro.
        // Todo puffle nasce com um bot: criação no banco + registro no Hub são uma operação só.
        try {
            const model = await adoptWithBot({
                store: this.botStore(),
                hub: new HubClient(this.user.config.hub),
                userId: this.user.id,
                typeId: typeId,
                name: name,
                bot: bot
            })

            this.addModel(model)

            this.user.send('adopt_pet', { id: model.id, coins: this.user.coins })
            this.user.addSystemMail(adoptPostcard, name)

        } catch (error) {
            if (error instanceof AdoptError) {
                this.user.send('error', { error: error.message })
                return
            }

            this.handler.error(error)
        }
    }

    async updatePets() {
        const updates = []

        // puffle-hub: puffles com bot não sofrem decay, não fogem (o que apagaria o vínculo) e não mandam cartões de fome
        const botIds = await this.getBotIds()

        for (const pet of this.values) {
            if (botIds.has(pet.id)) continue

            this.decreaseStats(pet)

            if (this.checkRunAway(pet)) continue
            await this.checkHungry(pet)

            updates.push(pet.dataValues)
        }

        if (updates.length) {
            this.sendUpdates(updates)
        }

        // Schedule next update
        this.petUpdate = setTimeout(() => this.updatePets(), updatePetsInterval)
    }

    // puffle-hub: remover um puffle também remove o bot (e encerra a sessão) no Hub
    remove(key) {
        super.remove(key)

        new HubClient(this.user.config.hub).removeBot(key).catch(() => {})
    }

    async getBotIds() {
        try {
            const ids = this.keys.map(Number)
            const bots = ids.length ? await this.db.petBots.findAll({ where: { petId: ids }, attributes: ['petId'] }) : []

            return new Set(bots.map(bot => bot.petId))

        } catch (error) {
            this.handler.error(error)

            // Na dúvida, protege todos: perder um puffle-bot é pior que não aplicar o decay
            return new Set(this.keys.map(Number))
        }
    }

    decreaseStats(pet) {
        // Prevent walking pets from running away
        const minStat = pet.walking ? 10 : 0

        pet.energy = this.getNewStat(pet.energy, minStat)
        pet.health = this.getNewStat(pet.health, minStat)
        pet.rest = this.getNewStat(pet.rest, minStat)
    }

    checkRunAway(pet) {
        // Can't run away whilst owner is in their igloo
        if (this.user.inOwnIgloo()) return false

        if (pet.dead) {
            this.user.addSystemMail(pets[pet.typeId].ranPostcard, pet.name)
            this.remove(pet.id)
        }

        return pet.dead
    }

    /**
     * Sends a postcard if the pet is hungry and one is not already associated.
     * Deleted postcards won't be resent until relogin.
     *
     * @param {Pets} pet - The pet instance to check
     */
    async checkHungry(pet) {
        if (!this.user.inOwnIgloo() && pet.hungry && !pet.feedPostcardId) {
            const postcard = await this.user.addSystemMail(feedPostcard, pet.name)

            pet.update({ feedPostcardId: postcard.id })
        }
    }

    sendUpdates(updates) {
        if (this.user.inOwnIgloo()) {
            this.user.room.send(this.user, 'update_pets', { updates: updates }, [])
        }

        // Bulk update
        this.model.bulkCreate(updates, { updateOnDuplicate: ['energy', 'health', 'rest'] })
    }

    checkName(name) {
        return isString(name) && isLength(name, 1, 12) && !invalidNameRegex.test(name)
    }

    getNewStat(stat, min = 0) {
        return clamp(stat - statLoss, min, 100)
    }

    stopPetUpdate() {
        clearTimeout(this.petUpdate)
    }

}

import { config } from './config.js'

/** Registro de bots em memória: petId -> bot. A fonte de verdade é a tabela pet_bots no servidor (F2). */
export class BotRegistry {
    constructor() {
        this.bots = new Map()
    }

    validate(input) {
        const petId = Number(input?.petId)
        if (!Number.isInteger(petId) || petId <= 0) return 'petId inválido'
        if (!config.providers.includes(input.provider)) return 'provedor inválido'
        if (typeof input.role !== 'string' || input.role.length > 200) return 'papel inválido'
        if (input.workdir != null && typeof input.workdir !== 'string') return 'workdir inválido'
        return null
    }

    register(input) {
        const error = this.validate(input)
        if (error) return { error }
        const bot = {
            petId: Number(input.petId),
            userId: input.userId ?? null,
            provider: input.provider,
            role: input.role,
            workdir: input.workdir || null,
            config: input.config && typeof input.config === 'object' ? input.config : {},
            status: 'stopped'
        }
        this.bots.set(bot.petId, bot)
        return { bot }
    }

    get(petId) {
        return this.bots.get(Number(petId))
    }

    update(petId, patch) {
        const bot = this.get(petId)
        if (!bot) return null
        for (const key of ['provider', 'role', 'workdir', 'config']) {
            if (key in patch) bot[key] = patch[key]
        }
        const error = this.validate(bot)
        return error ? { error } : { bot }
    }

    remove(petId) {
        return this.bots.delete(Number(petId))
    }

    list() {
        return [...this.bots.values()]
    }
}

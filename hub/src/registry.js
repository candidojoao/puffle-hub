import { randomBytes } from 'node:crypto'
import { config } from './config.js'

/** Registro de bots em memória: petId -> bot. A fonte de verdade é a tabela pet_bots no servidor (F2). */
const PERMISSION_MODES = ['default', 'acceptEdits', 'plan', 'auto']

/**
 * `config` vem do jogo (e, em última instância, do navegador): só chaves conhecidas, com valores que não viram opção de
 * linha de comando perigosa (ex.: nada de bypassPermissions). Retorna a mensagem de erro ou null.
 */
export function checkConfig(config) {
    if (config == null) return null
    if (typeof config !== 'object' || Array.isArray(config)) return 'config inválido'
    for (const [key, value] of Object.entries(config)) {
        if (key === 'model') {
            if (typeof value !== 'string' || !/^[A-Za-z0-9][\w.:/-]{0,79}$/.test(value)) return 'config.model inválido'
        } else if (key === 'permissionMode') {
            if (!PERMISSION_MODES.includes(value)) return `config.permissionMode inválido (use: ${PERMISSION_MODES.join(', ')})`
        } else {
            return `config.${key} não é uma opção conhecida`
        }
    }
    return null
}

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
        if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 12) return 'nome inválido (1 a 12 caracteres)'
        const configError = checkConfig(input.config)
        if (configError) return configError
        const clash = this.byName(input.name, input.userId)
        if (clash && clash.petId !== petId) return 'já existe um bot com esse nome'
        return null
    }

    register(input) {
        const candidate = { ...input, name: input?.name ?? `puffle${input?.petId}` }
        const error = this.validate(candidate)
        if (error) return { error }
        const bot = {
            petId: Number(candidate.petId),
            userId: candidate.userId ?? null,
            name: candidate.name.trim(),
            provider: candidate.provider,
            role: candidate.role,
            workdir: candidate.workdir || null,
            config: candidate.config && typeof candidate.config === 'object' ? candidate.config : {},
            status: 'stopped',
            // Segredos internos: nunca saem nas respostas JSON (toJSON abaixo).
            mcpToken: randomBytes(24).toString('hex'),
            hookToken: randomBytes(24).toString('hex'), // só fecha turnos do PRÓPRIO bot (D1); nunca o HUB_SECRET
            sessionId: null
        }
        Object.defineProperty(bot, 'toJSON', {
            enumerable: false,
            value() {
                const { mcpToken, hookToken, sessionId, ...pub } = this
                return pub
            }
        })
        this.bots.set(bot.petId, bot)
        return { bot }
    }

    get(petId) {
        return this.bots.get(Number(petId))
    }

    byMcpToken(token) {
        if (typeof token !== 'string' || !token) return null
        for (const bot of this.bots.values()) if (bot.mcpToken === token) return bot
        return null
    }

    byHookToken(token) {
        if (typeof token !== 'string' || !token) return null
        for (const bot of this.bots.values()) if (bot.hookToken === token) return bot
        return null
    }

    /** Busca por nome (sem diferenciar maiúsculas), no mesmo dono. */
    byName(name, userId = null) {
        const wanted = String(name ?? '').trim().toLowerCase()
        for (const bot of this.bots.values()) {
            if (bot.name.toLowerCase() === wanted && (bot.userId ?? null) === (userId ?? null)) return bot
        }
        return null
    }

    update(petId, patch) {
        const bot = this.get(petId)
        if (!bot) return null
        const before = { ...bot }
        for (const key of ['provider', 'role', 'workdir', 'config', 'name']) {
            if (key in patch) bot[key] = patch[key]
        }
        const error = this.validate(bot)
        if (error) {
            Object.assign(bot, before)
            return { error }
        }
        return { bot }
    }

    remove(petId) {
        return this.bots.delete(Number(petId))
    }

    list() {
        return [...this.bots.values()]
    }

    /** Bots do mesmo dono. */
    peers(userId) {
        return this.list().filter(b => (b.userId ?? null) === (userId ?? null))
    }
}

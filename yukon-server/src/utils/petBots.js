// puffle-hub: arquivo novo. Lógica da adoção com bot (F2), sem dependência de Sequelize/Socket.IO para ser testável.

export const botProviders = ['claude-code', 'codex', 'grok']

export class AdoptError extends Error {}

/** Chapéus que o cliente sabe desenhar (lista fechada: o valor vai para o banco e para o cliente). */
export const botHats = ['cartola', 'bone', 'coroa', 'capacete', 'festa', 'pirata']

/** Retorna { hat } (string da lista ou null = sem chapéu) ou { error }. */
export function validateHat(hat) {
    if (hat === null || hat === undefined || hat === '') return { hat: null }
    if (typeof hat !== 'string' || !botHats.includes(hat)) return { error: 'Chapéu inválido.' }
    return { hat }
}

/** Valida e normaliza o bot vindo do cliente. Retorna { bot } ou { error } (mensagem para o usuário). */
export function validateBot(bot) {
    if (!bot || typeof bot !== 'object' || Array.isArray(bot)) return { error: 'Escolha qual bot este puffle será.' }
    if (!botProviders.includes(bot.provider)) return { error: 'Provedor de bot inválido.' }
    const role = typeof bot.role === 'string' ? bot.role.trim() : ''
    if (role.length < 1 || role.length > 120) return { error: 'Descreva o papel do bot (até 120 caracteres).' }
    let workdir = null
    if (typeof bot.workdir === 'string') bot.workdir = toLinuxPath(bot.workdir) // caminhos colados do Windows viram caminhos do WSL
    if (bot.workdir !== undefined && bot.workdir !== null && bot.workdir !== '') {
        if (typeof bot.workdir !== 'string' || bot.workdir.length > 500 || !bot.workdir.startsWith('/') || bot.workdir.includes('\0')) {
            return { error: 'O diretório de trabalho precisa ser um caminho absoluto.' }
        }
        workdir = bot.workdir
    }
    let config = null
    if (bot.config !== undefined && bot.config !== null) {
        if (typeof bot.config !== 'object' || Array.isArray(bot.config) || JSON.stringify(bot.config).length > 4000) {
            return { error: 'Opções do bot inválidas.' }
        }
        config = bot.config
    }
    return { bot: { provider: bot.provider, role, workdir, config } }
}

/**
 * "@nome texto" -> { name, text } (nome sem diferenciar maiúsculas fica a cargo de quem chama).
 * Texto pode ter várias linhas e qualquer caractere (UTF-8). Retorna { error } se o formato estiver errado.
 */
export function parseBotMessage(message) {
    const clean = typeof message === 'string' ? message.trim() : ''

    if (!clean.startsWith('@')) return { error: 'Use: @nome mensagem' }

    const match = /^@(\S+)\s+([\s\S]+)$/.exec(clean)

    return match ? { name: match[1], text: match[2] } : { error: 'Use: @nome mensagem' }
}

/** Cliente HTTP do Hub (127.0.0.1). O segredo vem do config.json do servidor; nunca vai ao cliente do jogo. */
export class HubClient {
    constructor({ url, secret, timeoutMs = 5000 } = {}, fetchImpl = globalThis.fetch) {
        this.url = (url || '').replace(/\/$/, '')
        this.secret = secret
        this.timeoutMs = timeoutMs
        this.fetch = fetchImpl
    }

    get enabled() {
        return !!this.url && !!this.secret
    }

    async request(method, path, body, timeoutMs = this.timeoutMs) {
        let res
        try {
            res = await this.fetch(`${this.url}${path}`, {
                method,
                headers: { 'X-Hub-Secret': this.secret, 'Content-Type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(timeoutMs)
            })
        } catch {
            throw new AdoptError('O Hub está indisponível. Inicie o Hub e tente de novo.')
        }
        if (!res.ok) {
            let detail = ''
            try { detail = (await res.json()).error || '' } catch {}
            throw new AdoptError(`O Hub recusou o bot${detail ? `: ${detail}` : ''}.`)
        }
        return res
    }

    /** GET/POST/... com resposta JSON (usado pelo plugin Bots: providers, login, token de terminal). */
    async json(method, path, body, timeoutMs) {
        const res = await this.request(method, path, body, timeoutMs)
        try { return await res.json() } catch { return {} }
    }

    registerBot(payload) {
        return this.request('POST', '/bots', payload)
    }

    removeBot(petId) {
        return this.request('DELETE', `/bots/${petId}`)
    }
}

/**
 * Cria Pets + pet_bots + bot no Hub como uma única operação: se o Hub falhar (ou o commit falhar depois dele),
 * desfaz tudo — nunca sobra puffle sem bot nem bot sem puffle.
 * `store.begin()` devolve uma transação { createPet, createBot, commit, rollback }.
 */
export async function adoptWithBot({ store, hub, userId, typeId, name, bot }) {
    const v = validateBot(bot)
    if (v.error) throw new AdoptError(v.error)
    if (!hub?.enabled) throw new AdoptError('O Hub não está configurado no servidor.')

    const tx = await store.begin()
    let pet = null
    let registered = false
    try {
        pet = await tx.createPet({ userId, typeId, name })
        await tx.createBot(pet.id, v.bot)
        await hub.registerBot({ petId: pet.id, userId, name, ...v.bot })
        registered = true
        await tx.commit()
        return pet
    } catch (error) {
        await Promise.resolve(tx.rollback()).catch(() => {})
        if (registered) await hub.removeBot(pet.id).catch(() => {})
        throw error
    }
}


// puffle-hub: converte caminhos copiados do Windows para o formato do WSL (o Hub roda lá).
export function toLinuxPath(input) {
    const p = String(input || '').trim().replace(/^[\"']|[\"']$/g, '')

    let m = p.match(/^\\\\wsl(?:\.localhost|\$)\\[^\\]+\\?(.*)$/i)
    if (m) return '/' + m[1].replace(/\\/g, '/')

    m = p.match(/^([a-zA-Z]):[\\/]?(.*)$/)
    if (m) return `/mnt/${m[1].toLowerCase()}/` + m[2].replace(/\\/g, '/')

    return p
}

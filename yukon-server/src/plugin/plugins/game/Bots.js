// puffle-hub: arquivo novo. Ponte entre o cliente do jogo e o Hub (F1/F3): o cliente nunca fala com o Hub
// usando o segredo; o servidor chama o Hub e devolve só o necessário (status, tokens de uso único).
import GamePlugin from '@plugin/GamePlugin'

import { HubClient, AdoptError, botProviders, validateBot, validateHat, parseBotMessage } from '@utils/petBots'
import { hasProps, isNumber } from '@utils/validation'


export default class Bots extends GamePlugin {

    constructor(handler) {
        super(handler)

        this.events = {
            'get_providers': this.getProviders,
            'provider_login': this.providerLogin,
            'provider_test': this.providerTest,
            'send_message': this.botChat,
            'hub_events': this.hubEvents,
            'bot_action': this.botAction,
            'bot_get': this.botGet,
            'bot_update': this.botUpdate,
            'bot_hat': this.botHat,
            'bot_metrics': this.botMetrics,
            'bot_retire': this.botRetire,
            'join_server': this.syncBots,
            'provider_key': this.providerKey,
            'bot_terminal': this.botTerminal
        }
    }

    get hub() {
        return new HubClient(this.config.hub)
    }

    // URL do WebSocket do Hub vista pelo navegador (mesma máquina). Configurável em hub.publicUrl.
    get wsBase() {
        const url = this.config.hub?.publicUrl || this.config.hub?.url || ''

        return url.replace(/^http/, 'ws')
    }

    async safe(user, action, fn) {
        try {
            await fn()
        } catch (error) {
            const message = error instanceof AdoptError ? error.message : 'Falha ao falar com o Hub.'

            if (!(error instanceof AdoptError)) this.handler.error(error)

            user.send(action, { error: message })
        }
    }

    getProviders(args, user) {
        return this.safe(user, 'providers', async () => {
            const { providers } = await this.hub.json('GET', '/providers')

            user.send('providers', { providers })
        })
    }

    providerLogin(args, user) {
        if (!hasProps(args, 'provider') || !botProviders.includes(args.provider)) return

        return this.safe(user, 'provider_login', async () => {
            const { token } = await this.hub.json('POST', `/connections/${args.provider}/login`, {})

            user.send('provider_login', { provider: args.provider, token, url: `${this.wsBase}/login/${args.provider}` })
        })
    }

    providerTest(args, user) {
        if (!hasProps(args, 'provider') || !botProviders.includes(args.provider)) return

        return this.safe(user, 'provider_status', async () => {
            const status = await this.hub.json('POST', `/connections/${args.provider}/test`, {})

            user.send('provider_status', status)
        })
    }

    // T2: o registro do Hub é só memória (reiniciou, perdeu). O MySQL (pet_bots) é a fonte da verdade: registra no Hub os
    // bots que faltam. Nunca re-registra um que já existe (trocaria os tokens e derrubaria a sessão em andamento).
    async ensureBot(user, petId) {
        try {
            await this.hub.json('GET', `/bots/${petId}`)

            return
        } catch {
            // não está no Hub: registra a partir do banco
        }

        const row = await this.db.petBots.findOne({ where: { petId } })
        const pet = user.pets.get(petId)

        if (!row || !pet) return

        await this.hub.registerBot({
            petId, userId: user.id, name: pet.name, provider: row.provider, role: row.role, workdir: row.workdir, config: row.config
        })
    }

    async syncBots(args, user) {
        try {
            for (const id of user.pets.keys.map(Number)) {
                await this.ensureBot(user, id)
            }
        } catch {
            // Hub fora do ar: o jogo segue normalmente; os bots voltam no próximo login ou na próxima mensagem
        }
    }

    // F4: "@nome texto" -> o bot do dono com esse nome. Resposta assíncrona (bot_message); o jogo não trava.
    botChat(args, user) {
        if (!hasProps(args, 'message') || typeof args.message !== 'string' || !args.message.trimStart().startsWith('@')) return

        const parsed = parseBotMessage(args.message)
        const max = this.config.hub?.maxMessage || 20000

        if (parsed.error) {
            return user.send('bot_message', { error: parsed.error })
        }

        const { name, text } = parsed

        if (name.toLowerCase() === 'todos') {
            if (text.length > max) return user.send('bot_message', { error: `Mensagem acima do limite (${max} caracteres).` })

            return Promise.all(user.pets.values.map(p => this.sendToBot(user, p, text)))
        }

        const pet = user.pets.values.find(p => p.name.toLowerCase() === name.toLowerCase())

        if (!pet) {
            return user.send('bot_message', { error: `Puffle "${name}" não encontrado.` })
        }

        if (text.length > max) {
            return user.send('bot_message', { petId: pet.id, error: `Mensagem acima do limite (${max} caracteres).` })
        }

        return this.sendToBot(user, pet, text)
    }

    // o Hub segura a resposta até o bot terminar o turno (pode demorar): sem o timeout curto padrão
    sendToBot(user, pet, text) {
        return this.safe(user, 'bot_message', async () => {
            await this.ensureBot(user, pet.id)

            const reply = await this.hub.json('POST', `/bots/${pet.id}/messages`, { text }, this.config.hub?.replyTimeoutMs || 660000)

            user.send('bot_message', { petId: pet.id, name: pet.name, short: reply.short, full: reply.full })
        })
    }

    // F1: chave da API do Grok. Vai direto ao Hub (arquivo 0600); o servidor não guarda nem registra (ver BaseHandler)
    providerKey(args, user) {
        if (!hasProps(args, 'provider', 'apiKey') || args.provider !== 'grok' || typeof args.apiKey !== 'string') return

        return this.safe(user, 'provider_key', async () => {
            await this.hub.json('PUT', '/connections/grok', { apiKey: args.apiKey })

            user.send('provider_key', { provider: 'grok', configured: true })
        })
    }

    // F8: token de uso único para o cliente ouvir os eventos do Hub (status, respostas, conversas entre bots)
    hubEvents(args, user) {
        return this.safe(user, 'hub_events', async () => {
            const { token } = await this.hub.json('POST', '/sessions/*/token', {})

            user.send('hub_events', { token, url: `${this.wsBase}/events` })
        })
    }

    // F6: dados do bot do puffle (para o formulário de configuração)
    botGet(args, user) {
        if (!hasProps(args, 'petId') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        return this.safe(user, 'bot_get', async () => {
            const row = await this.db.petBots.findOne({ where: { petId: args.petId } })

            user.send('bot_get', row
                ? { petId: args.petId, provider: row.provider, role: row.role, workdir: row.workdir, config: row.config, hat: row.hat }
                : { petId: args.petId, error: 'Este puffle não tem bot.' })
        })
    }

    // F6: trocar provedor/papel/diretório sem readotar. Hub primeiro (valida), depois o banco (fonte da verdade); a sessão atual é
    // encerrada para a próxima mensagem abrir uma já com a nova configuração.
    botUpdate(args, user) {
        if (!hasProps(args, 'petId', 'bot') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        const v = validateBot(args.bot)

        if (v.error) return user.send('bot_update', { petId: args.petId, error: v.error })

        // F6: renomear (opcional). Mesmas regras da adoção; não pode repetir o nome de outro puffle do dono.
        const pet = user.pets.get(args.petId)
        const newName = typeof args.name === 'string' ? args.name.trim() : null
        const rename = newName !== null && newName !== pet.name

        if (rename) {
            const clash = user.pets.values.some(p => p.id !== pet.id && p.name.toLowerCase() === newName.toLowerCase())

            if (!user.pets.checkName(newName) || clash) {
                return user.send('bot_update', { petId: args.petId, error: clash ? 'Você já tem um puffle com esse nome.' : 'Nome inválido (1 a 12 letras).' })
            }
        }

        return this.safe(user, 'bot_update', async () => {
            await this.ensureBot(user, args.petId)

            // Hub primeiro (ele valida nome único e config): se recusar, nada foi alterado no banco.
            await this.hub.json('PATCH', `/bots/${args.petId}`, rename ? { ...v.bot, name: newName } : v.bot)

            if (rename) {
                await pet.update({ name: newName })
            }

            await this.db.petBots.update(
                { provider: v.bot.provider, role: v.bot.role, workdir: v.bot.workdir, config: v.bot.config },
                { where: { petId: args.petId } }
            )
            await this.hub.json('POST', `/bots/${args.petId}/stop`, {})

            user.send('bot_update', { petId: args.petId, ok: true, name: pet.name, provider: v.bot.provider, role: v.bot.role, workdir: v.bot.workdir })
        })
    }

    // F6: chapéu do puffle (lista fechada; é só visual, não passa pelo Hub)
    botHat(args, user) {
        if (!hasProps(args, 'petId') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        const v = validateHat(args.hat)

        if (v.error) return user.send('bot_hat', { petId: args.petId, error: v.error })

        return this.safe(user, 'bot_hat', async () => {
            const row = await this.db.petBots.findOne({ where: { petId: args.petId } })

            if (!row) return user.send('bot_hat', { petId: args.petId, error: 'Este puffle não tem bot.' })

            await row.update({ hat: v.hat })
            user.send('bot_hat', { petId: args.petId, ok: true, hat: v.hat })
        })
    }

    // Fase 3: métricas do bot (turnos, duração do último turno, uso de contexto) para o cabeçalho do terminal
    botMetrics(args, user) {
        if (!hasProps(args, 'petId') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        return this.safe(user, 'bot_metrics', async () => {
            await this.ensureBot(user, args.petId)

            const metrics = await this.hub.json('GET', `/bots/${args.petId}/metrics`)

            user.send('bot_metrics', { petId: args.petId, ...metrics })
        })
    }

    // F6: aposentar o puffle (some do iglu; o bot e a sessão são removidos do Hub e pet_bots cai em cascata)
    botRetire(args, user) {
        if (!hasProps(args, 'petId') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        const pet = user.pets.get(args.petId)

        user.pets.remove(args.petId)
        user.send('bot_retire', { petId: args.petId, name: pet.name })
    }

    // F6: iniciar/parar/reiniciar a sessão do bot (só o dono do puffle)
    botAction(args, user) {
        if (!hasProps(args, 'petId', 'action') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return
        if (!['start', 'stop', 'restart'].includes(args.action)) return

        return this.safe(user, 'bot_action', async () => {
            await this.ensureBot(user, args.petId)
            await this.hub.json('POST', `/bots/${args.petId}/${args.action}`, {})

            user.send('bot_action', { petId: args.petId, action: args.action, ok: true })
        })
    }

    // F3: token de uso único para a aba </> abrir o terminal do bot. Só o dono do puffle recebe.
    botTerminal(args, user) {
        if (!hasProps(args, 'petId') || !isNumber(args.petId) || !user.pets.includes(args.petId)) return

        return this.safe(user, 'bot_terminal', async () => {
            await this.ensureBot(user, args.petId)

            const { token } = await this.hub.json('POST', `/sessions/${args.petId}/token`, {})

            user.send('bot_terminal', { petId: args.petId, token, url: `${this.wsBase}/term/${args.petId}` })
        })
    }

}

import { EventEmitter } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { config } from './config.js'
import { writeBotSettings, ptyEnv } from './launch.js'

const SERVER = 'puffle-hub'
export const TOOL_NAMES = ['listar_bots', 'enviar_para_bot', 'ler_saida'].map(t => `mcp__${SERVER}__${t}`)

/**
 * Liga tarefas, sessões e MCP. Emite 'talk' { taskId, de, para, texto, tipo } para o jogo mostrar
 * balões puffle→puffle, o log da conversa e o status "conversando com X".
 */
export class Orchestrator extends EventEmitter {
    constructor({ registry, sessions, tasks }) {
        super()
        this.registry = registry
        this.sessions = sessions
        this.tasks = tasks
        this.botTask = new Map() // petId -> tarefa em que o bot está atuando
        sessions.launchOptions = bot => this.launchOptions(bot)
    }

    /** Opções do spawn interativo (D1): hooks, MCP do Hub, identidade e ambiente SEM segredos. */
    launchOptions(bot) {
        return {
            settingsPath: writeBotSettings(bot),
            mcpConfigPath: this.mcpConfigPath(bot),
            systemPrompt: this.systemPrompt(bot),
            mcpUrl: `http://${config.host}:${config.port}/mcp`,
            // Codex lê o token MCP de uma variável de ambiente (bearer_token_env_var); o Claude usa o arquivo 0600.
            env: ptyEnv(bot, bot.provider === 'codex' ? { HUB_MCP_TOKEN: bot.mcpToken } : {})
        }
    }

    /** Prefixos das mensagens injetadas (D1). O fallback headless mantém o formato antigo. */
    chatText(text) {
        return config.headlessFallback ? text : `[chat] ${text}`
    }

    botText(from, text) {
        return config.headlessFallback ? `[Mensagem de ${from.name} (${from.role})] ${text}` : `[${from.name} → você] ${text}`
    }

    /** Arquivo de config MCP por bot (0600): o token fica fora do argv e do `ps`. */
    mcpConfigPath(bot) {
        const dir = join(homedir(), '.cache', 'puffle-hub')
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        const file = join(dir, `mcp-${bot.petId}.json`)
        writeFileSync(file, JSON.stringify({
            mcpServers: {
                [SERVER]: {
                    type: 'http',
                    url: `http://${config.host}:${config.port}/mcp`,
                    headers: { Authorization: `Bearer ${bot.mcpToken}` }
                }
            }
        }), { mode: 0o600 })
        return file
    }

    systemPrompt(bot) {
        return [
            `Você é "${bot.name}", um puffle-agente com o papel: ${bot.role}.`,
            'Você vive num iglu do Puffle Hub com outros puffles-agentes.',
            'Use a ferramenta listar_bots para ver os outros e enviar_para_bot para pedir algo a um deles;',
            'ler_saida mostra o terminal de outro bot. Só fale com outros bots quando o pedido atual exigir.',
            'Mensagens que chegam ao seu terminal vêm prefixadas: "[chat] …" é o usuário falando pelo chat do jogo;',
            '"[Nome → você] …" é outro puffle falando com você. Responda normalmente: a sua resposta final volta sozinha a quem perguntou.',
            'Responda em português, de forma objetiva; a primeira frase da resposta vira o balão de fala.'
        ].join(' ')
    }

    runOptions(bot) {
        return { mcpConfigPath: this.mcpConfigPath(bot), systemPrompt: this.systemPrompt(bot) }
    }

    /** Tarefa iniciada pelo usuário (`@nome …`). */
    async startTask(petId, text) {
        const bot = this.registry.get(petId)
        if (!bot) throw Object.assign(new Error('bot não encontrado'), { status: 404 })
        const task = this.tasks.create(bot.petId)
        this.botTask.set(bot.petId, task)
        try {
            return await this.sessions.message(bot.petId, this.chatText(text), { ...this.runOptions(bot), origin: 'chat' })
        } finally {
            this.tasks.end(task)
            this.botTask.delete(bot.petId)
        }
    }

    /** Chamada MCP `enviar_para_bot` feita por `caller`. Lança Error com mensagem legível ao bot. */
    async delegate(caller, targetName, text) {
        const task = this.botTask.get(caller.petId)
        if (!task) throw new Error('Você não está atendendo uma tarefa; só pode falar com outros bots durante um pedido do usuário.')
        const target = this.registry.byName(targetName, caller.userId)
        if (!target) throw new Error(`Puffle "${targetName}" não encontrado.`)
        if (typeof text !== 'string' || !text.trim()) throw new Error('Mensagem vazia.')
        if (text.length > config.maxMessage) throw new Error('Mensagem acima do limite.')

        const gate = this.tasks.enter(task, caller.petId, target.petId)
        if (gate.error) {
            // Teto da tarefa atingido: além do erro ao bot, avisa o usuário (aparece no jogo).
            if (gate.limit) this.emit('task_limit', { taskId: task.id, raiz: task.root, de: caller.petId, motivo: gate.error })
            throw new Error(`Recusado: ${gate.error}.`)
        }

        this.botTask.set(target.petId, task)
        this.emit('talk', { taskId: task.id, de: caller.petId, para: target.petId, texto: text, tipo: 'pergunta' })
        try {
            const reply = await this.sessions.message(
                target.petId,
                this.botText(caller, text),
                { ...this.runOptions(target), origin: `bot:${caller.name}` }
            )
            this.emit('talk', { taskId: task.id, de: target.petId, para: caller.petId, texto: reply.full, tipo: 'resposta' })
            return reply.full
        } finally {
            this.tasks.leave(task, target.petId)
            this.botTask.delete(target.petId)
        }
    }
}

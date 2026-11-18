const PROTOCOL_FALLBACK = '2025-06-18'
const MAX_OUTPUT_CHARS = 4000

const TOOLS = [
    {
        name: 'listar_bots',
        description: 'Lista os puffles-agentes do mesmo dono: nome, provedor, papel e status.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
        name: 'enviar_para_bot',
        description: 'Envia uma mensagem a outro puffle-agente (pelo nome) e aguarda a resposta dele. Só funciona enquanto você atende um pedido do usuário.',
        inputSchema: {
            type: 'object',
            properties: {
                nome: { type: 'string', description: 'Nome do puffle destino' },
                mensagem: { type: 'string', description: 'O que você quer pedir ou perguntar' }
            },
            required: ['nome', 'mensagem'],
            additionalProperties: false
        }
    },
    {
        name: 'ler_saida',
        description: 'Lê as últimas linhas do terminal de outro puffle-agente (somente leitura, truncado).',
        inputSchema: {
            type: 'object',
            properties: {
                nome: { type: 'string', description: 'Nome do puffle' },
                linhas: { type: 'integer', minimum: 1, maximum: 200, description: 'Quantas linhas (padrão 40)' }
            },
            required: ['nome'],
            additionalProperties: false
        }
    }
]

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\x1b[@-Z\\-_]/g
const SECRETS = [
    /\bsk-[A-Za-z0-9_-]{16,}/g,
    /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
    /\b(?:api[_-]?key|token|secret|password)\s*[=:]\s*\S+/gi
]

/** Remove sequências ANSI e padrões comuns de segredo antes de devolver a saída a outro bot. */
export function sanitizeOutput(text) {
    let out = String(text).replace(ANSI, '').replace(/\r/g, '')
    for (const re of SECRETS) out = out.replace(re, '[removido]')
    return out
}

const ok = text => ({ content: [{ type: 'text', text }] })
const fail = text => ({ content: [{ type: 'text', text }], isError: true })

/** Servidor MCP mínimo (JSON-RPC sobre HTTP). `bot` é o chamador, identificado pelo token. */
export function createMcpHandler({ registry, sessions, orchestrator }) {
    async function callTool(bot, name, args = {}) {
        try {
            if (name === 'listar_bots') {
                const peers = registry.peers(bot.userId).map(b => ({
                    nome: b.name, provedor: b.provider, papel: b.role, status: b.status, voce: b.petId === bot.petId
                }))
                return ok(JSON.stringify(peers, null, 2))
            }
            if (name === 'enviar_para_bot') {
                return ok(await orchestrator.delegate(bot, args.nome, args.mensagem))
            }
            if (name === 'ler_saida') {
                const target = registry.byName(args.nome, bot.userId)
                if (!target) return fail(`Puffle "${args.nome}" não encontrado.`)
                const raw = sessions.scrollback(target.petId)
                if (!raw) return ok('(sem saída de terminal: o bot não tem sessão ativa)')
                const lines = Math.min(Math.max(Number(args.linhas) || 40, 1), 200)
                const text = sanitizeOutput(raw).split('\n').slice(-lines).join('\n')
                return ok(text.slice(-MAX_OUTPUT_CHARS))
            }
            return fail(`Ferramenta desconhecida: ${name}`)
        } catch (error) {
            return fail(error.message)
        }
    }

    /** Retorna a resposta JSON-RPC, ou null para notificações (HTTP 202). */
    async function handle(message, bot) {
        const { id, method, params } = message ?? {}
        const reply = result => ({ jsonrpc: '2.0', id, result })
        const error = (code, text) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: text } })

        if (id === undefined) return null // notificação (ex.: notifications/initialized)
        switch (method) {
            case 'initialize':
                return reply({
                    protocolVersion: params?.protocolVersion || PROTOCOL_FALLBACK,
                    capabilities: { tools: {} },
                    serverInfo: { name: 'puffle-hub', version: '0.1.0' }
                })
            case 'ping':
                return reply({})
            case 'tools/list':
                return reply({ tools: TOOLS })
            case 'tools/call':
                return reply(await callTool(bot, params?.name, params?.arguments))
            default:
                return error(-32601, `Método não suportado: ${method}`)
        }
    }

    return { handle, TOOLS }
}

import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'

/**
 * Última mensagem de texto do assistente num transcript JSONL do Claude Code.
 * Ignora mensagens só com tool_use/thinking; junta os blocos de texto da última que tiver texto.
 */
export function lastAssistantText(jsonl) {
    const lines = String(jsonl).split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim()
        if (!line) continue
        let entry
        try { entry = JSON.parse(line) } catch { continue }
        const message = entry.message
        if (entry.type !== 'assistant' || message?.role !== 'assistant') continue
        const content = message.content
        const text = typeof content === 'string'
            ? content
            : (content ?? []).filter(b => b?.type === 'text').map(b => b.text).join('\n')
        if (text.trim()) return text.trim()
    }
    return ''
}

/** Tokens de contexto usados no último turno: input + cache_read + cache_creation da última mensagem do assistente com `usage`. */
export function lastContextTokens(jsonl) {
    const lines = String(jsonl).split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim()
        if (!line) continue
        let entry
        try { entry = JSON.parse(line) } catch { continue }
        const usage = entry.type === 'assistant' ? entry.message?.usage : null
        if (!usage) continue
        const n = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0)
        if (n > 0) return n
    }
    return null
}

/** Lê só o final do arquivo (transcripts crescem): o que importa está nas últimas linhas. */
export function lastContextTokensFromFile(path, tailBytes = 400_000) {
    try {
        const size = statSync(path).size
        const fd = openSync(path, 'r')
        try {
            const start = Math.max(0, size - tailBytes)
            const buf = Buffer.alloc(size - start)
            readSync(fd, buf, 0, buf.length, start)
            return lastContextTokens(buf.toString('utf8'))
        } finally {
            closeSync(fd)
        }
    } catch {
        return null
    }
}

export function lastAssistantTextFromFile(path) {
    try {
        return lastAssistantText(readFileSync(path, 'utf8'))
    } catch {
        return ''
    }
}

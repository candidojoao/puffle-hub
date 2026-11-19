import { readFileSync } from 'node:fs'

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

export function lastAssistantTextFromFile(path) {
    try {
        return lastAssistantText(readFileSync(path, 'utf8'))
    } catch {
        return ''
    }
}

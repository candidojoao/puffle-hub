import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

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

/**
 * Codex: uso de contexto no último `token_count` do rollout (`~/.codex/sessions/.../rollout-*-<id>.jsonl`).
 * Retorna { tokens, window } (prompt do último chamado ao modelo e janela do modelo) ou null.
 */
export function codexContext(jsonl) {
    const lines = String(jsonl).split('\n')
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim()
        if (!line) continue
        let entry
        try { entry = JSON.parse(line) } catch { continue }
        const p = entry.payload
        if (entry.type !== 'event_msg' || p?.type !== 'token_count' || !p.info) continue
        const tokens = p.info.last_token_usage?.input_tokens ?? p.info.last_token_usage?.total_tokens
        if (Number.isFinite(tokens) && tokens > 0) return { tokens, window: p.info.model_context_window ?? null }
    }
    return null
}

/** Acha o rollout de uma conversa do Codex pelo id (o nome do arquivo termina com ele). */
export function findCodexRollout(sessionId, dir = join(homedir(), '.codex', 'sessions')) {
    if (!/^[0-9a-f-]{8,64}$/i.test(String(sessionId))) return null // o id vira parte de um nome de arquivo: só UUID
    try {
        const hit = readdirSync(dir, { recursive: true }).find(f => String(f).endsWith(`-${sessionId}.jsonl`))
        return hit ? join(dir, String(hit)) : null
    } catch {
        return null
    }
}

export function codexContextFromSession(sessionId, dir) {
    const path = findCodexRollout(sessionId, dir)
    if (!path) return null
    try {
        const size = statSync(path).size
        const fd = openSync(path, 'r')
        try {
            const start = Math.max(0, size - 600_000)
            const buf = Buffer.alloc(size - start)
            readSync(fd, buf, 0, buf.length, start)
            return codexContext(buf.toString('utf8'))
        } finally {
            closeSync(fd)
        }
    } catch {
        return null
    }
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

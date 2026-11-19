#!/usr/bin/env node
import { codexContextFromSession } from '../src/transcript.js'
// `notify` do Codex: o JSON do evento chega como último argumento. Mesmas regras do hook do Claude.
const url = process.env.HUB_HOOK_URL
const token = process.env.HUB_HOOK_TOKEN

try {
    const raw = process.argv[process.argv.length - 1]
    const input = JSON.parse(raw)
    if (url && token && input?.type === 'agent-turn-complete') {
        const sessionId = input['thread-id'] ?? input.thread_id ?? input['session-id'] ?? null // id da conversa (codex resume)
        // Métrica de contexto: lê o rollout da conversa (tenta de novo se o token_count ainda não foi gravado)
        let ctx = sessionId ? codexContextFromSession(sessionId) : null
        if (!ctx && sessionId) {
            await new Promise(resolve => setTimeout(resolve, 300))
            ctx = codexContextFromSession(sessionId)
        }
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                event: 'codex-notify',
                turn_id: input['turn-id'] ?? input.turn_id ?? null,
                session_id: sessionId,
                context_tokens: ctx?.tokens ?? null,
                context_window: ctx?.window ?? null,
                last_assistant_message: input['last-assistant-message'] ?? input.last_assistant_message ?? ''
            }),
            signal: AbortSignal.timeout(3000)
        })
    }
} catch {
    // silencioso de propósito
}
process.exit(0)

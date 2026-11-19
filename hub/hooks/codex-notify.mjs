#!/usr/bin/env node
// `notify` do Codex: o JSON do evento chega como último argumento. Mesmas regras do hook do Claude.
const url = process.env.HUB_HOOK_URL
const token = process.env.HUB_HOOK_TOKEN

try {
    const raw = process.argv[process.argv.length - 1]
    const input = JSON.parse(raw)
    if (url && token && input?.type === 'agent-turn-complete') {
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                event: 'codex-notify',
                turn_id: input['turn-id'] ?? input.turn_id ?? null,
                session_id: input['thread-id'] ?? input.thread_id ?? input['session-id'] ?? null, // id da conversa (codex resume)
                last_assistant_message: input['last-assistant-message'] ?? input.last_assistant_message ?? ''
            }),
            signal: AbortSignal.timeout(3000)
        })
    }
} catch {
    // silencioso de propósito
}
process.exit(0)

#!/usr/bin/env node
// Hook do Claude Code (SessionStart | UserPromptSubmit | Stop) -> POST para o Hub.
// REGRAS (D1): sempre exit 0, NADA em stdout (stdout/exit 2/decision:block fariam o CLI continuar),
// timeout curto, autenticação pelo token de hook DESTE bot (nunca o HUB_SECRET).
import { lastAssistantTextFromFile, lastContextTokensFromFile } from '../src/transcript.js'

const url = process.env.HUB_HOOK_URL
const token = process.env.HUB_HOOK_TOKEN

async function readStdin() {
    const chunks = []
    for await (const c of process.stdin) chunks.push(c)
    return Buffer.concat(chunks).toString('utf8')
}

try {
    if (url && token) {
        const input = JSON.parse((await readStdin()) || '{}')
        const payload = {
            event: input.hook_event_name,
            session_id: input.session_id,
            prompt_id: input.prompt_id ?? null,
            prompt: typeof input.prompt === 'string' ? input.prompt : undefined,
            source: input.source,
            last_assistant_message: input.last_assistant_message
        }
        if (payload.event === 'Stop' && !payload.last_assistant_message && input.transcript_path) {
            payload.last_assistant_message = lastAssistantTextFromFile(input.transcript_path)
        }
        if (payload.event === 'Stop' && input.transcript_path) {
            payload.context_tokens = lastContextTokensFromFile(input.transcript_path) // métrica: tamanho do contexto
            if (payload.context_tokens == null) {
                // o Claude pode ainda não ter gravado o turno no transcript quando o Stop dispara: tenta mais uma vez
                await new Promise(resolve => setTimeout(resolve, 300))
                payload.context_tokens = lastContextTokensFromFile(input.transcript_path)
            }
        }
        await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(3000)
        })
    }
} catch {
    // silencioso de propósito
}
process.exit(0)

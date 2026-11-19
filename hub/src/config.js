const env = process.env

export const config = {
    host: '127.0.0.1', // nunca 0.0.0.0 (constituição, §9)
    port: Number(env.HUB_PORT || 7070),
    secret: env.HUB_SECRET || '',
    allowedOrigins: (env.ALLOWED_ORIGINS || 'http://localhost:8080,http://127.0.0.1:8080')
        .split(',').map(s => s.trim()).filter(Boolean),
    claudeBin: env.CLAUDE_BIN || 'claude',
    codexBin: env.CODEX_BIN || 'codex',
    // Grok (API oficial da xAI, compatível com a da OpenAI). Modelo padrão confirmado na doc da xAI em 2026-11-18.
    xaiBaseUrl: (env.XAI_BASE_URL || 'https://api.x.ai/v1').replace(/\/$/, ''),
    xaiModel: env.XAI_MODEL || 'grok-4.7',
    codexModel: env.CODEX_MODEL || '', // vazio = padrão do CLI
    // Janela de contexto do Grok para o % nas métricas. SUPOSIÇÃO (não confirmada na doc da xAI): ajuste conforme o modelo.
    xaiContextWindow: Number(env.XAI_CONTEXT_WINDOW ?? 256_000),
    codexReadyDelayMs: Number(env.CODEX_READY_DELAY_MS || 5000),
    maxMessage: Number(env.BOTS_MAX_MESSAGE || 20000),
    headlessTimeoutMs: Number(env.HEADLESS_TIMEOUT_MS || 600000),
    scrollbackBytes: 1024 * 1024,
    // Guardas da delegação entre bots (F8)
    maxHops: Number(env.TASK_MAX_HOPS || 4),
    maxMessages: Number(env.TASK_MAX_MESSAGES || 12),
    taskTimeoutMs: Number(env.TASK_TIMEOUT_MS || 600000),
    // Sessão interativa (D1)
    turnTimeoutMs: Number(env.TURN_TIMEOUT_MS || 600000),
    ackTimeoutMs: Number(env.ACK_TIMEOUT_MS || 30000),
    readyTimeoutMs: Number(env.READY_TIMEOUT_MS || 60000),
    injectEnterDelayMs: Number(env.INJECT_ENTER_DELAY_MS || 300),
    // Janela de contexto usada para o % de contexto nas métricas (Claude Code padrão: 200k tokens)
    contextWindow: Number(env.CONTEXT_WINDOW ?? 200_000),
    // Sessões ociosas (sem turno, sem ninguém olhando o terminal) são encerradas para liberar memória (cada CLI usa centenas de MB).
    // Voltam sozinhas na próxima mensagem. 0 desliga.
    // Teto de sessões de CLI vivas ao mesmo tempo (memória). Passou do teto: encerra a ociosa mais antiga; sem ociosa, recusa.
    maxSessions: Number(env.MAX_SESSIONS ?? 8),
    sessionIdleMs: Number(env.SESSION_IDLE_MS ?? 1_800_000),
    headlessFallback: env.HEADLESS_FALLBACK === '1' || env.HEADLESS_FALLBACK === 'true',
    tokenTtlMs: 60_000,
    providers: ['claude-code', 'codex', 'grok']
}

export function assertConfig() {
    if (config.secret.length < 16) {
        throw new Error('HUB_SECRET ausente ou curto (mínimo 16 caracteres). Defina no .env.')
    }
}

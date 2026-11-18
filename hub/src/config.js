const env = process.env

export const config = {
    host: '127.0.0.1', // nunca 0.0.0.0 (constituição, §9)
    port: Number(env.HUB_PORT || 7070),
    secret: env.HUB_SECRET || '',
    allowedOrigins: (env.ALLOWED_ORIGINS || 'http://localhost:8080,http://127.0.0.1:8080')
        .split(',').map(s => s.trim()).filter(Boolean),
    claudeBin: env.CLAUDE_BIN || 'claude',
    maxMessage: Number(env.BOTS_MAX_MESSAGE || 20000),
    headlessTimeoutMs: Number(env.HEADLESS_TIMEOUT_MS || 600000),
    scrollbackBytes: 1024 * 1024,
    tokenTtlMs: 60_000,
    providers: ['claude-code', 'codex', 'grok']
}

export function assertConfig() {
    if (config.secret.length < 16) {
        throw new Error('HUB_SECRET ausente ou curto (mínimo 16 caracteres). Defina no .env.')
    }
}

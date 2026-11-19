import { config } from './config.js'

/**
 * Estado de conexão por provedor (F1). Só usa o RESULTADO dos comandos dos CLIs (`--version`, `auth status`,
 * `login status`): nunca lê arquivos de credencial e nunca devolve e-mail, organização, token ou chave.
 * status: 'conectado' | 'nao_configurado' | 'erro'.
 */
export class ProviderChecker {
    constructor(adapters) {
        this.adapters = adapters // objeto vivo do SessionManager (testes podem trocar adapters)
        this.cache = new Map() // provider -> último resultado
    }

    /** @param {{deep?: boolean}} opts deep: teste que gasta uma chamada de modelo (só por ação explícita). */
    async check(provider, { deep = false } = {}) {
        const adapter = this.adapters[provider]
        const base = { provider, implemented: !!adapter }
        let result
        if (!adapter) {
            result = { status: 'erro', detail: 'adapter ainda não implementado' }
        } else {
            const health = await adapter.healthCheck()
            if (typeof adapter.authStatus !== 'function') {
                // Sem CLI (Grok): "conectado" = há chave guardada no Hub.
                result = health.ok
                    ? { status: 'conectado', detail: health.detail }
                    : { status: 'nao_configurado', detail: health.detail }
            } else if (!health.ok) {
                result = { status: 'erro', detail: 'CLI não encontrado: instale o CLI deste provedor' }
            } else {
                const { loggedIn } = await adapter.authStatus()
                if (!loggedIn) {
                    result = { status: 'nao_configurado', detail: 'não autenticado: use "Entrar"' }
                } else if (deep && typeof adapter.modelCheck === 'function') {
                    const m = await adapter.modelCheck()
                    result = m.ok ? { status: 'conectado', detail: m.detail } : { status: 'erro', detail: m.detail }
                } else {
                    result = { status: 'conectado', detail: health.detail }
                }
            }
        }
        const full = { ...base, ok: result.status === 'conectado', ...result, lastCheckedAt: new Date().toISOString() }
        this.cache.set(provider, full)
        return full
    }

    async list() {
        return Promise.all(config.providers.map(p => this.check(p)))
    }
}

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Segredos dos provedores que NÃO têm CLI (hoje: a chave da API da xAI para o Grok).
 * Ficam só no Hub (arquivo 0600 fora do repo) e nunca saem em respostas, logs ou no ambiente dos bots.
 */
const dir = () => join(process.env.HUB_CONFIG_DIR || join(homedir(), '.config', 'puffle-hub'))
const file = () => join(dir(), 'connections.json')

function load() {
    try {
        return existsSync(file()) ? JSON.parse(readFileSync(file(), 'utf8')) : {}
    } catch {
        return {}
    }
}

function save(data) {
    mkdirSync(dir(), { recursive: true, mode: 0o700 })
    writeFileSync(file(), JSON.stringify(data), { mode: 0o600 })
    chmodSync(file(), 0o600)
}

export function getApiKey(provider) {
    return load()[provider]?.apiKey || null
}

export function hasApiKey(provider) {
    return !!getApiKey(provider)
}

export function setApiKey(provider, apiKey) {
    const data = load()
    data[provider] = { ...data[provider], apiKey, updatedAt: new Date().toISOString() }
    save(data)
}

export function clearApiKey(provider) {
    const data = load()
    delete data[provider]
    save(data)
}

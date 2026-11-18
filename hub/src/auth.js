import { randomBytes, timingSafeEqual } from 'node:crypto'

export function secretMatches(provided, expected) {
    if (typeof provided !== 'string' || !expected) return false
    const a = Buffer.from(provided)
    const b = Buffer.from(expected)
    return a.length === b.length && timingSafeEqual(a, b)
}

/** Tokens curtos, de uso único, emitidos por petId (ou '*' para /events). */
export class TokenStore {
    constructor(ttlMs, now = () => Date.now()) {
        this.ttlMs = ttlMs
        this.now = now
        this.tokens = new Map()
    }

    issue(scope) {
        this.sweep()
        const token = randomBytes(24).toString('hex')
        this.tokens.set(token, { scope: String(scope), expires: this.now() + this.ttlMs })
        return token
    }

    /** Consome o token: retorna true uma única vez, se válido e do escopo certo. */
    consume(token, scope) {
        const entry = this.tokens.get(token)
        if (!entry) return false
        this.tokens.delete(token)
        return entry.expires > this.now() && entry.scope === String(scope)
    }

    sweep() {
        const t = this.now()
        for (const [k, v] of this.tokens) if (v.expires <= t) this.tokens.delete(k)
    }
}

export function originAllowed(origin, allowed) {
    return typeof origin === 'string' && allowed.includes(origin)
}

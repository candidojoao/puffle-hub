import { randomUUID } from 'node:crypto'

/**
 * Tarefa de delegação: só dentro dela um bot pode falar com outro (F8, "só quando delegado").
 * Guardas: profundidade máxima (saltos), total de mensagens, timeout, sem autoenvio, sem ciclo/ocupado.
 */
export class TaskManager {
    constructor({ maxHops, maxMessages, timeoutMs, now = () => Date.now() }) {
        this.maxHops = maxHops
        this.maxMessages = maxMessages
        this.timeoutMs = timeoutMs
        this.now = now
    }

    create(rootPetId) {
        return {
            id: randomUUID(),
            root: Number(rootPetId),
            active: true,
            messages: 0,
            deadline: this.now() + this.timeoutMs,
            busy: new Set([Number(rootPetId)]), // bots atendendo dentro da tarefa
            depth: new Map([[Number(rootPetId), 0]])
        }
    }

    /** Autoriza `from` a chamar `to`. Retorna { ok: true } ou { error }. */
    enter(task, from, to) {
        from = Number(from)
        to = Number(to)
        if (!task?.active) return { error: 'tarefa encerrada' }
        if (this.now() > task.deadline) {
            task.active = false
            return { error: 'tempo da tarefa esgotado', limit: true }
        }
        if (from === to) return { error: 'um bot não pode enviar mensagem para si mesmo' }
        if (task.busy.has(to)) return { error: 'ciclo detectado ou bot ocupado nesta tarefa' }
        const depth = (task.depth.get(from) ?? 0) + 1
        if (depth > this.maxHops) return { error: `limite de ${this.maxHops} saltos atingido`, limit: true }
        if (task.messages >= this.maxMessages) return { error: `limite de ${this.maxMessages} mensagens atingido`, limit: true }
        task.messages += 1
        task.depth.set(to, depth)
        task.busy.add(to)
        return { ok: true }
    }

    leave(task, to) {
        task.busy.delete(Number(to))
    }

    end(task) {
        task.active = false
    }
}

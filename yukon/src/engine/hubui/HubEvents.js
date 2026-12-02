// puffle-hub: eventos do Hub no jogo (F8): status dos bots, conversas entre bots (balões puffle->puffle,
// "conversando com X", log) e aviso de teto de mensagens. O token vem do servidor do jogo (uso único).
import { setPetStatus, setPetWorking } from './PetBalloon'

const cut = (text, n = 140) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim()
    return clean.length > n ? clean.slice(0, n).trimEnd() + '…' : clean
}

export default function connectHubEvents(plugin, { url, token }) {
    const { network, world, interface: ui } = plugin
    network.botStatus = network.botStatus || {}
    network.botLog = network.botLog || {}

    const petOf = id => {
        const room = world.room
        return room && room.pets ? room.pets[id] : null
    }
    const log = (petId, entry) => ((network.botLog[petId] = network.botLog[petId] || []).push({ at: Date.now(), ...entry }))

    const ws = new WebSocket(`${url}?token=${encodeURIComponent(token)}`)
    ws.onmessage = event => {
        let m
        try { m = JSON.parse(event.data) } catch { return }

        if (m.type === 'status') {
            network.botStatus[m.petId] = m.status

            // "Trabalhando…" em cima do puffle e dança enquanto o bot trabalha; sem balões de fala
            const pet = petOf(m.petId)
            if (pet && pet.startDance) (m.status === 'working' ? pet.startDance() : pet.stopDance())
            if (pet) setPetWorking(pet, m.status === 'working')
            if (pet) setPetStatus(pet, m.status === 'error' ? 'erro' : null)
        } else if (m.type === 'talk') {
            const from = petOf(m.de)
            const to = petOf(m.para)
            log(m.de, { kind: 'talk', direction: 'enviou', other: m.para, tipo: m.tipo, full: m.texto })
            log(m.para, { kind: 'talk', direction: 'recebeu', other: m.de, tipo: m.tipo, full: m.texto })

            // (sem balão de fala: o puffle que trabalha mostra "Trabalhando…" e dança; a conversa fica no log da aba </>)
        } else if (m.type === 'task_limit') {
            ui.prompt.showError(`Limite da tarefa entre bots atingido: ${m.motivo}`)
        }
    }
    ws.onerror = () => {}

    // Hub reiniciou ou a rede caiu: pede um token novo ao servidor do jogo e reconecta (tentativas a cada 3 s)
    ws.onclose = () => {
        if (network.hubEventsWs !== ws) return

        network.hubEventsWs = null
        setTimeout(() => plugin.requestEvents(), 3000)
    }

    return ws
}

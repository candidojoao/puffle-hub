// puffle-hub: respostas dos bots (chat @nome). O balão curto aparece sobre o puffle; o texto completo fica no log.
import Plugin from '../Plugin'

import showPetBalloon, { setPetLabel } from '@engine/hubui/PetBalloon'
import { splitPages } from '@engine/hubui/pages'
import setPetHat from '@engine/hubui/PetHat'
import connectHubEvents from '@engine/hubui/HubEvents'
import { captureKeyboard } from '@engine/hubui/ui'


export default class Bots extends Plugin {

    constructor(network) {
        super(network)

        this.events = {
            'bot_message': this.botMessage,
            'bot_retire': this.botRetire,
            'hub_events': this.hubEvents,
            'bot_get': this.botInfo,
            'bot_hat': this.botHat,
            'load_player': this.requestEvents
        }

        // Log das conversas por puffle (a aba </> / log do bot lê daqui)
        network.botLog = network.botLog || {}

        // Rótulo sob o puffle (provedor · papel): consulta cada puffle uma vez (bot_get) e desenha ao aparecer na sala
        network.botInfo = network.botInfo || {}
        this.asked = new Set()
        setInterval(() => this.labelPets(), 2000)
    }

    // F8: depois do login pede o token e abre o WebSocket de eventos do Hub (uma vez por sessão do jogo)
    requestEvents() {
        if (this.network.hubEventsWs) return

        this.network.send('hub_events')
    }

    hubEvents(args) {
        if (args.error) {
            // Hub fora do ar: tenta de novo em alguns segundos (o jogo segue normal)
            if (!this.network.hubEventsWs) setTimeout(() => this.requestEvents(), 5000)
            return
        }

        if (this.network.hubEventsWs) return

        this.network.hubEventsWs = connectHubEvents(this, args)
    }

    labelPets() {
        let room = null
        try { room = this.world.room } catch (e) { return } // o mundo ainda não existe (login/menus)
        if (!room || !room.pets) return

        for (const pet of Object.values(room.pets)) {
            if (!pet.active) continue

            // dança enquanto o Hub diz que o bot está trabalhando (cobre puffles que aparecem depois do evento de status)
            const working = (this.network.botStatus || {})[pet.id] === 'working'
            if (working && !pet.dancing) pet.startDance()
            else if (!working && pet.dancing) pet.stopDance()

            const info = this.network.botInfo[pet.id]

            if (info) {
                // puffle-hub (UI-13): o rótulo é o NOME do puffle, no mesmo estilo do nome do pinguim (provedor e papel ficam na ficha do puffle)
                if (!pet.phLabel || pet.phLabel.text !== pet.name) setPetLabel(pet, pet.name)
                if ((pet.phHatName || null) !== (info.hat || null)) setPetHat(pet, info.hat || null)
            } else if (!this.asked.has(pet.id)) {
                this.asked.add(pet.id)
                this.network.send('bot_get', { petId: pet.id })
            }
        }
    }

    botInfo(args) {
        if (args.error) return

        this.network.botInfo[args.petId] = { provider: args.provider, role: args.role, hat: args.hat || null }
        const pet = this.world.room && this.world.room.pets ? this.world.room.pets[args.petId] : null
        if (pet && pet.phLabel) { pet.phLabel.destroy(); pet.phLabel = null } // papel/provedor mudou: redesenha
    }

    botHat(args) {
        if (args.error) {
            this.interface.prompt.showError(args.error)
            return
        }

        const info = this.network.botInfo[args.petId]
        if (info) info.hat = args.hat || null

        const pet = this.world.room && this.world.room.pets ? this.world.room.pets[args.petId] : null
        if (pet) setPetHat(pet, args.hat || null)
    }

    // F6: puffle aposentado: sai da sala e da lista do jogador; painéis HTML abertos (terminal, configuração) são fechados
    botRetire(args) {
        for (const overlay of document.querySelectorAll('.ph-overlay')) overlay.remove()
        captureKeyboard(this.game, false)

        const room = this.world.room
        const pet = room && room.pets ? room.pets[args.petId] : null

        if (pet) {
            if (pet.phBalloon) pet.phBalloon.destroy()
            if (pet.phStatus) pet.phStatus.destroy()
            if (pet.phLabel) pet.phLabel.destroy()
            if (pet.phHat) pet.phHat.destroy()
            if (pet.petCard && pet.petCard.pet === pet) pet.petCard.close()

            // para o que pode estar pendente (caminhada, temporizador de movimento) para não tocar animação de um puffle já destruído
            if (pet.removeUpdateTimer) pet.removeUpdateTimer()
            if (pet.scene && pet.scene.tweens) pet.scene.tweens.killTweensOf(pet)
            if (pet.anims && pet.anims.stop) pet.anims.stop()

            pet.destroy()
            delete room.pets[args.petId]
        }

        const client = this.world.client
        if (client && client.pets) client.pets = client.pets.filter(id => id !== args.petId)
        if (this.network.botLog) delete this.network.botLog[args.petId]
    }

    botMessage(args) {
        if (args.error) {
            this.interface.prompt.showError(args.error)
            return
        }

        const log = (this.network.botLog[args.petId] = this.network.botLog[args.petId] || [])
        log.push({ at: Date.now(), name: args.name, short: args.short, full: args.full })

        const room = this.world.room
        const pet = room && room.pets ? room.pets[args.petId] : null

        if (pet) {
            showPetBalloon(pet, args.full || args.short)
        } else if (this.world.client && this.world.client.id) {
            // puffle fora da sala atual (ex.: no iglu): mostra sobre o próprio pinguim
            this.interface.showTextBalloon(this.world.client.id, splitPages(`${args.name}: ${args.full || args.short}`.replace(/\|/g, '/'), 110).slice(0, 12).join('|'), false)
        }
    }

}

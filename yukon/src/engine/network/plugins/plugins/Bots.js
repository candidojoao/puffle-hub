// puffle-hub: respostas dos bots (chat @nome). O balão curto aparece sobre o puffle; o texto completo fica no log.
import Plugin from '../Plugin'

import showPetBalloon from '@engine/hubui/PetBalloon'
import connectHubEvents from '@engine/hubui/HubEvents'
import { captureKeyboard } from '@engine/hubui/ui'


export default class Bots extends Plugin {

    constructor(network) {
        super(network)

        this.events = {
            'bot_message': this.botMessage,
            'bot_retire': this.botRetire,
            'hub_events': this.hubEvents,
            'load_player': this.requestEvents
        }

        // Log das conversas por puffle (a aba </> / log do bot lê daqui)
        network.botLog = network.botLog || {}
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

    // F6: puffle aposentado: sai da sala e da lista do jogador; painéis HTML abertos (terminal, configuração) são fechados
    botRetire(args) {
        for (const overlay of document.querySelectorAll('.ph-overlay')) overlay.remove()
        captureKeyboard(this.game, false)

        const room = this.world.room
        const pet = room && room.pets ? room.pets[args.petId] : null

        if (pet) {
            if (pet.phBalloon) pet.phBalloon.destroy()
            if (pet.phStatus) pet.phStatus.destroy()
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
        const more = args.full && args.short && args.full.length > args.short.length

        if (pet) {
            showPetBalloon(pet, args.short + (more ? ' …' : ''))
        } else if (this.world.client && this.world.client.id) {
            // puffle fora da sala atual (ex.: no iglu): mostra sobre o próprio pinguim
            this.interface.showTextBalloon(this.world.client.id, `${args.name}: ${args.short}`.slice(0, 120), false)
        }
    }

}

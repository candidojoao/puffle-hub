// puffle-hub: respostas dos bots (chat @nome). O balão curto aparece sobre o puffle; o texto completo fica no log.
import Plugin from '../Plugin'

import showPetBalloon from '@engine/hubui/PetBalloon'
import connectHubEvents from '@engine/hubui/HubEvents'


export default class Bots extends Plugin {

    constructor(network) {
        super(network)

        this.events = {
            'bot_message': this.botMessage,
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

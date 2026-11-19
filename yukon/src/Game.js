import './patches/patches'
import ensureFontFallbacks from '@engine/hubui/fontFallbacks' // puffle-hub
import { installTextTranslation } from '@engine/hubui/ptbr' // puffle-hub

import Boot from '@engine/boot/Boot'
import InterfaceController from '@engine/interface/InterfaceController'
import MemoryManager from '@engine/memory/MemoryManager'
import RuffleController from '@engine/ruffle/RuffleController'
import WorldController from '@engine/world/WorldController'

import Network from '@engine/network/Network'
import registerNinePatchContainerFactory from '@engine/utils/ninepatch/registerNinePatchContainerFactory'
import SoundManager from '@engine/sound/SoundManager'

import game from './data/game'
import './styles/game.css'


export default class Game extends Phaser.Game {

    constructor(config) {
        super(config)

        this.logBanner()

        // Removes focus from active element
        this.canvas.addEventListener('click', () => document.activeElement.blur())

        this.crumbs = config.crumbs

        // puffle-hub: referência global só para depuração/testes automatizados (não usada pelo jogo)
        window.__game = this
        this.network = new Network(this)

        // howler.js based sound manager
        this.soundManager = new SoundManager(this)

        registerNinePatchContainerFactory()

        // Add initial scenes
        this.scene.add('InterfaceController', InterfaceController)
        this.scene.add('MemoryManager', MemoryManager)
        this.scene.add('RuffleController', RuffleController)
        this.scene.add('WorldController', WorldController)

        // Start boot
        this.scene.add('Boot', Boot, true)
    }

    logBanner() {
        // Please leave this line here for credit purposes
        console.log('%cYukon Client\nhttps://github.com/wizguin/yukon', 'font-size: 25px;')
        console.log(`Version ${VERSION}`)
    }

}

// puffle-hub: declara fontes de reserva antes de iniciar (as fontes originais não estão no repo)
ensureFontFallbacks()
installTextTranslation()

window.onload = () => {
    new Game(game)
}

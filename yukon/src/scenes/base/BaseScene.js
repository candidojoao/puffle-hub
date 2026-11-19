// puffle-hub: registra (uma vez por id) as strings ausentes, para completar os textos próprios (tools/fix-crumbs-paths.py).
// Função de módulo, não método: `getString` é emprestada por outras classes (ex.: ClientController) e não pode depender de `this`.
function reportMissingString(id) {
    const seen = (window.__missingStrings = window.__missingStrings || new Set())

    if (!seen.has(id)) {
        seen.add(id)
        console.warn(`[puffle-hub] string ausente: ${id}`)
    }
}

export default class BaseScene extends Phaser.Scene {

    init() {
        this.crumbs = this.game.crumbs
        this.network = this.game.network
        this.soundManager = this.game.soundManager

        this.interface = this.scene.get('InterfaceController')
        this.memory = this.scene.get('MemoryManager')
        this.ruffle = this.scene.get('RuffleController')
        this.world = this.scene.get('WorldController')

        this.input.on('pointerover', () => this.interface.resetCursor(this))
    }

    getString(...args) {
        return args.map(id => {
            const text = this.crumbs.strings[id.toLowerCase()]
            if (text === undefined) reportMissingString(id)

            return text || id
        }).join(' ')
    }

    getFormatString(id, ...args) {
        // puffle-hub: texto ausente (strings não convertidas) usa o próprio id em vez de quebrar
        if (this.crumbs.strings[id.toLowerCase()] === undefined) reportMissingString(id)

        return Phaser.Utils.String.Format(this.crumbs.strings[id.toLowerCase()] || id, args)
    }

    setMusic() {
        if (this.music) {
            this.playMusic(this.music)
        } else {
            this.stopMusic()
        }
    }

    playMusic(key) {
        this.soundManager?.playMusic(key)
    }

    stopMusic() {
        this.soundManager?.stopMusic()
    }

}

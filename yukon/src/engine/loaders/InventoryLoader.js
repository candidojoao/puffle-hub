import BaseLoader from './BaseLoader'


export default class InventoryLoader extends BaseLoader {

    constructor(scene, inventory) {
        super(scene)

        this.inventory = inventory
        // Item slot sprites (inventory grid)
        this.slots = inventory.slots

        this.page
        // puffle-hub: ids cujo ícone falhou (não são mais listados)
        this.failed = new Set()
        this.validSlots = ['large-box', 'large-box-hover']

        this.baseURL = '/assets/media/clothing/icon/120/'
        this.keyPrefix = 'clothing/icon/120/'
    }

    loadPage(page) {
        this.page = page

        for (let [index, slot] of this.slots.entries()) {
            if (slot.item) {
                slot.item.destroy()
            }

            if (slot.spinner) {
                slot.spinner.destroy()
            }

            let item = page[index]

            if (item) {
                slot.setInteractive()
                slot.setFrame('large-box')
                this.addSpinner(slot)
                this.loadItem(item)

            } else {
                slot.disableInteractive()
                slot.setFrame('large-box-empty')
            }
        }

        this.start()
    }

    addSpinner(slot) {
        let spinner = this.scene.add.image(slot.x, slot.y, 'main', 'spinner')
        spinner.setDisplaySize(slot.displayWidth * 0.5, slot.displayHeight * 0.5) // puffle-hub: não maior que o slot
        this.inventory.container.add(spinner)

        this.scene.tweens.add({
            targets: spinner,
            angle: { from: 0, to: 180 },
            duration: 900,
            repeat: -1,
            ease: 'Cubic'
        })

        slot.spinner = spinner
    }

    loadItem(item) {
        let key = `${this.keyPrefix}${item}`

        if (this.checkComplete('image', key, () => {
            this.onFileComplete(key, item)
        })) {
            return
        }

        this.image(key, `${item}.png`)
    }

    onFileComplete(key, item) {
        if (!this.textureExists(key)) {
            return
        }

        this.memory.register(key)

        this.addIcon(item, key)
    }

    onLoadError(file) {
        let item = this.getKeyId(file.key)

        // puffle-hub: sem ícone local. Em vez do frame 'x-icon' (inexistente) e do carregando gigante, desenha um quadrinho no tamanho do slot.
        this.failed.add(String(item))
        this.addPlaceholder(item)
    }

    addPlaceholder(item) {
        if (!this.inventory.visible || !this.page) return

        let index = this.page.indexOf(item)
        let slot = this.slots[index]

        if (!slot || !this.validSlots.includes(slot.frame.name)) return

        if (slot.item) slot.item.destroy()
        if (slot.spinner) slot.spinner.destroy()

        const size = Math.round(Math.min(slot.displayWidth, slot.displayHeight) * 0.7)
        const half = size / 2
        const g = this.scene.add.graphics({ x: slot.x, y: slot.y })

        g.fillStyle(0xe8edf3, 1)
        g.fillRoundedRect(-half, -half, size, size, 10)
        g.lineStyle(3, 0x9aa7b5, 1)
        g.strokeRoundedRect(-half, -half, size, size, 10)
        g.lineStyle(5, 0x9aa7b5, 1)
        g.lineBetween(-half * 0.4, -half * 0.4, half * 0.4, half * 0.4)
        g.lineBetween(half * 0.4, -half * 0.4, -half * 0.4, half * 0.4)

        this.inventory.container.add(g)

        g.id = item
        slot.item = g
    }

    addIcon(item, key, frame = null) {
        if (!this.inventory.visible || !this.textureExists(key)) {
            return
        }

        let index = this.page.indexOf(item)
        let slot = this.slots[index]

        if (!slot || !this.validSlots.includes(slot.frame.name)) {
            return
        }

        if (slot.item) {
            slot.item.destroy()
        }

        if (slot.spinner) {
            slot.spinner.destroy()
        }

        let icon = this.scene.add.image(slot.x, slot.y, key, frame)
        this.inventory.container.add(icon)

        icon.id = item
        slot.item = icon
    }

}

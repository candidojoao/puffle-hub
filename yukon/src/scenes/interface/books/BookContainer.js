import BaseDynamicWidget from '@scenes/base/BaseDynamicWidget'


export default class BookContainer extends BaseDynamicWidget {

    constructor(key) {
        super(key)

        // Current page number
        this.page = 0
        // Array of pages defined in derived class
        this.pages
        // Buttons container defined in derived class
        this.buttons

        this.isBook = true

        // puffle-hub: setas do teclado viram a página (só com o livro aberto)
        this.scene.input.keyboard?.on('keydown-RIGHT', () => { if (this.active && this.visible) this.nextPage() })
        this.scene.input.keyboard?.on('keydown-LEFT', () => { if (this.active && this.visible) this.prevPage() })

        this.scene.events.once('update', () =>
            this.setCoins(this.world.client.coins)
        )
    }

    showPage(page) {
        // puffle-hub: transição de página (deslize + fade) em vez de troca seca; sem animação na primeira exibição
        const old = this.pages[this.page]
        const animate = old && old.visible && page !== this.page && this.scene && this.scene.tweens
        const dir = page > this.page ? 1 : -1

        if (animate) this.finishTurn()

        // Hide current page
        this.setPageVisible(false)

        // Show new page
        this.page = page
        this.setPageVisible()

        // Update button visibility
        this.setButtonsVisible()

        this.enlargeHitAreas()

        if (animate) this.animateTurn(old, this.pages[page], dir)
    }

    animateTurn(old, next, dir) {
        this.turning = [old, next]

        // a página antiga some rápido por baixo, a nova desliza para o lugar
        old.visible = true
        old.alpha = 1
        this.scene.tweens.add({
            targets: old, alpha: 0, x: -dir * 40, duration: 150, ease: 'Sine.easeIn',
            onComplete: () => { if (old !== this.pages[this.page]) old.visible = false; old.alpha = 1; old.x = 0 }
        })

        next.alpha = 0
        next.x = dir * 60
        this.scene.tweens.add({
            targets: next, alpha: 1, x: 0, duration: 260, ease: 'Cubic.easeOut',
            onComplete: () => { this.turning = null }
        })
    }

    /** Termina na hora uma virada em andamento (cliques rápidos), deixando só a página atual visível. */
    finishTurn() {
        if (!this.turning) return

        for (const page of this.turning) {
            this.scene.tweens.killTweensOf(page)
            page.alpha = 1
            page.x = 0
        }
        for (const page of this.pages) page.visible = false
        this.turning = null
    }

    /** As dobras de página (page_left/right, close_*) são pequenas (47x136): aumenta a área de clique em 30 px por lado. */
    enlargeHitAreas() {
        const page = this.pages[this.page]
        if (!page || !page.list) return

        for (const child of page.list) {
            const name = child.frame && child.frame.name
            if (!name || !/^(page_left|page_right|close_left|close_right)$/.test(name) || !child.input || !child.input.hitArea || child.input.phExpanded) continue

            const area = child.input.hitArea
            if (area.setTo) area.setTo(-30, -30, child.width + 60, child.height + 60)
            child.input.phExpanded = true
        }
    }

    nextPage() {
        let page = this.page + 1
        if (page > this.pages.length - 1) {
            return
        }

        this.showPage(page)
    }

    prevPage() {
        let page = this.page - 1
        if (page < 0) {
            return
        }

        this.showPage(page)
    }

    setPageVisible(visible = true) {
        this.pages[this.page].visible = visible
    }

    setButtonsVisible() {
        // Not visible on first and last page
        let visible = this.page > 0 && this.page < this.pages.length - 1

        this.buttons.visible = visible
    }

    setCoins(coins) {
        if (this.coins) {
            this.coins.text = `YOUR COINS: ${coins}`
        }
    }

}

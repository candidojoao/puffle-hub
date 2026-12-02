// puffle-hub: balão de fala ancorado no PUFFLE (F5). Desenhado com Graphics + Text (sem sprites do jogo).
// Texto longo vira páginas (cada uma com tempo de leitura proporcional) para dar para ler tudo o que o puffle diz.
import { splitPages, readMs } from './pages'

const MAX_PAGES = 12
const PAGE_CHARS = 170

export default function showPetBalloon(pet, text, { error = false, ms = 9000 } = {}) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phBalloon) pet.phBalloon.destroy()

    let pages = splitPages(text, PAGE_CHARS)
    if (!pages.length) return

    if (pages.length > MAX_PAGES) {
        pages = pages.slice(0, MAX_PAGES)
        pages[MAX_PAGES - 1] += ' … (resposta completa na aba </>)'
    }

    const container = room.add.container(pet.x, pet.y - 70)
    container.setDepth(100000)
    pet.phBalloon = container

    const follow = () => { container.setPosition(pet.x, pet.y - 70); container.setVisible(pet.visible) }
    room.events.on('update', follow)

    let timer = null
    const cleanup = () => {
        room.events.off('update', follow)
        if (timer) timer.remove(false)
        if (pet.phBalloon === container) pet.phBalloon = null
    }
    container.once('destroy', cleanup)

    const render = index => {
        container.removeAll(true)

        const shown = pages[index]
        const label = room.add.text(0, 0, shown, {
            fontFamily: 'Arial', fontSize: '22px', color: error ? '#7a0b0b' : '#10243f', align: 'center', wordWrap: { width: 360 }
        })
        label.setOrigin(0.5, 1)

        const padX = 16
        const padY = 10
        const counterH = pages.length > 1 ? 16 : 0
        const w = Math.max(label.width + padX * 2, 70)
        const h = label.height + padY * 2 + counterH
        const bg = room.add.graphics()
        bg.fillStyle(error ? 0xffe3e0 : 0xffffff, 0.97)
        bg.lineStyle(3, 0x10243f, 1)
        bg.fillRoundedRect(-w / 2, -h - 14, w, h, 14)
        bg.strokeRoundedRect(-w / 2, -h - 14, w, h, 14)
        bg.fillTriangle(-10, -14, 10, -14, 0, 2)
        label.setPosition(0, -14 - padY - counterH)

        container.add([bg, label])

        if (pages.length > 1) {
            const counter = room.add.text(w / 2 - 10, -14 - 6, `${index + 1}/${pages.length}`, { fontFamily: 'Arial', fontSize: '13px', color: '#5b6b82' })
            counter.setOrigin(1, 1)
            container.add(counter)
        }

        const wait = pages.length > 1 ? readMs(shown) : Math.max(ms, readMs(shown))
        timer = room.time.delayedCall(wait, () => (index + 1 < pages.length ? render(index + 1) : container.destroy()))
    }

    render(0)
}

/** Rótulo sob o puffle (ex.: "conversando com Maestro"). `null` remove. */
export function setPetStatus(pet, text) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phStatus) {
        pet.phStatus.destroy()
        pet.phStatus = null
    }

    if (!text) return

    const label = room.add.text(pet.x, pet.y + 86, text, {
        fontFamily: 'Arial', fontSize: '18px', color: '#ffffff', backgroundColor: '#0a4b91', padding: { x: 8, y: 3 }
    })
    label.setOrigin(0.5, 0)
    label.setDepth(100000)
    pet.phStatus = label

    const follow = () => { label.setPosition(pet.x, pet.y + 86); label.setVisible(pet.visible) }
    room.events.on('update', follow)
    label.once('destroy', () => room.events.off('update', follow))
}

/** Rótulo fixo sob o puffle: provedor e papel do bot (ex.: "Claude Code · revisor"). */
export function setPetLabel(pet, text) {
    const room = pet.room
    if (!room || !pet.active) return

    if (pet.phLabel) {
        pet.phLabel.destroy()
        pet.phLabel = null
    }

    if (!text) return

    // puffle-hub (UI-13): mesmo estilo do nome do pinguim (PenguinLoader.nameStyle): Arial 24, preto, centralizado, sem fundo.
    const label = room.add.text(pet.x, pet.y + 28, text, {
        fontFamily: 'Arial', fontSize: '22px', color: '#000000', align: 'center'
    })
    label.setOrigin(0.5, 0)
    label.setDepth(99999)
    pet.phLabel = label

    const follow = () => { label.setPosition(pet.x, pet.y + 28); label.setVisible(pet.visible) } // puffle passeando: nome some do chão do iglu
    room.events.on('update', follow)
    label.once('destroy', () => room.events.off('update', follow))
}


/**
 * Indicador "Trabalhando…" em cima do puffle enquanto o bot trabalha (substitui os balões de fala dos puffles).
 * `on = false` remove. Segue o puffle e some junto com ele (puffle passeando).
 */
export function setPetWorking(pet, on) {
    const room = pet.room
    if (!room || !pet.active) return

    if (!on) {
        if (pet.phWorking) { pet.phWorking.destroy(); pet.phWorking = null }
        return
    }

    if (pet.phWorking) return

    const w = 150
    const h = 36
    const bg = room.add.graphics()
    bg.fillStyle(0xffffff, 0.96)
    bg.lineStyle(3, 0x10243f, 1)
    bg.fillRoundedRect(-w / 2, -h - 12, w, h, 14)
    bg.strokeRoundedRect(-w / 2, -h - 12, w, h, 14)
    bg.fillTriangle(-9, -12, 9, -12, 0, 1)

    const label = room.add.text(-w / 2 + 16, -12 - h / 2, 'Trabalhando', { fontFamily: 'Arial', fontSize: '19px', fontStyle: 'bold', color: '#10243f' })
    label.setOrigin(0, 0.5)
    const dots = room.add.text(label.x + label.width + 1, -12 - h / 2, '', { fontFamily: 'Arial', fontSize: '19px', fontStyle: 'bold', color: '#10243f' })
    dots.setOrigin(0, 0.5)

    const container = room.add.container(pet.x, pet.y - 78, [bg, label, dots])
    container.setDepth(100001)
    pet.phWorking = container

    let step = 0
    const tick = room.time.addEvent({ delay: 400, loop: true, callback: () => { step = (step + 1) % 4; dots.setText('.'.repeat(step)) } })
    const follow = () => { container.setPosition(pet.x, pet.y - 78); container.setVisible(pet.visible) }
    room.events.on('update', follow)

    container.once('destroy', () => {
        tick.remove(false)
        room.events.off('update', follow)
        if (pet.phWorking === container) pet.phWorking = null
    })
}
